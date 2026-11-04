import { Body, Controller, Delete, Get, Param, Post, Put, Res } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Response } from 'express';
import { Repository } from 'typeorm';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { requiredVendorId } from 'src/common/tenant-scope';
import { applyDocumentFilters, paginateQuery } from 'src/common/document-list';
import { ExportService } from 'src/common/export.service';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { SupplierKhataService } from './supplier-khata.service';
import { SupplierTransaction, SupplierTransactionType } from './models/supplier-transaction.entity';
import { SupplierTransactionCreateDto, SupplierTransactionListDto, SupplierTransactionUpdateDto } from './models/supplier-khata.dto';

@ActorTypes(ActorType.CLIENT)
@Controller('supplier-transactions')
export class SupplierTransactionController {
    constructor(
        private khataService: SupplierKhataService,
        private exportService: ExportService,
        @InjectRepository(SupplierTransaction, 'MainConnection') private readonly transactionRepository: Repository<SupplierTransaction>,
    ) { }

    private listQuery(actor: AuthActor, body: SupplierTransactionListDto) {
        const query = this.transactionRepository
            .createQueryBuilder('entry')
            .leftJoinAndSelect('entry.supplier', 'supplier')
            .leftJoinAndSelect('entry.bank', 'bank')
            .leftJoinAndSelect('entry.goods_receipt', 'goods_receipt')
            .leftJoinAndSelect('entry.created_by', 'created_by');
        // The khata belongs to the business, not a branch, so no store filter here.
        applyDocumentFilters(query, 'entry', { ...actor, clientstore_id: null } as AuthActor, {
            vendorId: requiredVendorId(actor),
            search: body.search,
            startDate: body.startDate,
            endDate: body.endDate,
        }, {
            storeColumns: [],
            dateColumn: 'transaction_date',
            searchColumns: ['entry.transaction_number', 'entry.reference', 'entry.note', 'supplier.name', 'goods_receipt.grn_number'],
        });
        if (body.supplier_id) query.andWhere('entry.supplier_id = :supplierId', { supplierId: body.supplier_id });
        if (body.type) query.andWhere('entry.type = :type', { type: body.type });
        if (body.method) query.andWhere('entry.method = :method', { method: body.method });
        const direction = body.sortBy === 'Oldest' ? 'ASC' : 'DESC';
        return query.orderBy('entry.transaction_date', direction).addOrderBy('entry.id', direction);
    }

    @HasPermission('supplier_khata_view')
    @Post('v1/list')
    async list(@Actor() actor: AuthActor, @Body() body: SupplierTransactionListDto) {
        return paginateQuery(this.listQuery(actor, body), body.page || 1, body.take || 10);
    }

    @HasPermission('supplier_khata_view')
    @Post('v1/kpis')
    async kpis(@Actor() actor: AuthActor, @Body() body: SupplierTransactionListDto) {
        const rows = await this.listQuery(actor, { ...body, type: undefined })
            .select('entry.type', 'type')
            .addSelect('COUNT(*)', 'count')
            .addSelect('COALESCE(SUM(entry.amount), 0)', 'amount')
            .groupBy('entry.type')
            .orderBy()
            .getRawMany();
        const pick = (type: SupplierTransactionType) => rows.find((row) => row.type === type);
        return {
            paymentCount: Number(pick(SupplierTransactionType.PAYMENT)?.count || 0),
            paymentAmount: parseFloat(pick(SupplierTransactionType.PAYMENT)?.amount || 0),
            debitNoteAmount: parseFloat(pick(SupplierTransactionType.DEBIT_NOTE)?.amount || 0),
            creditNoteAmount: parseFloat(pick(SupplierTransactionType.CREDIT_NOTE)?.amount || 0),
        };
    }

    @HasPermission('supplier_payments_create')
    @Post()
    async create(@Actor() actor: AuthActor, @Body() body: SupplierTransactionCreateDto) {
        const row = await this.khataService.createEntry(actor, requiredVendorId(actor), body);
        return this.get(actor, row.id);
    }

    @HasPermission('supplier_khata_view')
    @Get(':id')
    async get(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.khataService.accessible(actor, id, this.khataService.detailRelations);
    }

    @HasPermission('supplier_payments_edit')
    @Put(':id')
    async update(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: SupplierTransactionUpdateDto) {
        const row = await this.khataService.accessible(actor, id);
        await this.khataService.updateEntry(row, body);
        return this.get(actor, row.id);
    }

    @HasPermission('supplier_payments_delete')
    @Delete(':id')
    async delete(@Actor() actor: AuthActor, @Param('id') id: number) {
        const row = await this.khataService.accessible(actor, id);
        await this.khataService.softDelete(row.id);
        return { message: 'Success' };
    }

    @HasPermission('supplier_khata_view')
    @Post('export/:format')
    async export(@Actor() actor: AuthActor, @Param('format') format: string, @Body() body: SupplierTransactionListDto, @Res() res: Response) {
        const rows = await this.listQuery(actor, body).getMany();
        const columns = [
            { header: 'Number', key: 'transaction_number', width: 16 },
            { header: 'Date', key: 'transaction_date', width: 12 },
            { header: 'Supplier', key: 'supplier', width: 24, value: (row: any) => row.supplier?.name },
            { header: 'Type', key: 'type', width: 12 },
            { header: 'Method', key: 'method', width: 14, value: (row: any) => [row.method, row.bank?.name].filter(Boolean).join(' · ') },
            { header: 'Reference', key: 'reference', width: 16 },
            { header: 'Bill', key: 'goods_receipt', width: 16, value: (row: any) => row.goods_receipt?.grn_number },
            { header: 'Amount', key: 'amount', width: 14 },
        ];
        if (format === 'pdf') {
            return this.exportService.pdf(res, 'Supplier Payments', columns, rows);
        }
        return this.exportService.excel(res, 'Supplier Payments', columns, rows);
    }
}
