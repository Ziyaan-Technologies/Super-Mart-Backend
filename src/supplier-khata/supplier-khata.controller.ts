import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import * as moment from 'moment-timezone';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { requiredVendorId } from 'src/common/tenant-scope';
import { ExportService } from 'src/common/export.service';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { roundAmount } from 'src/common/decimal.transformer';
import { SupplierKhataService } from './supplier-khata.service';
import { SupplierKhataListDto, SupplierStatementDto } from './models/supplier-khata.dto';

// Supplier khata: what we owe each supplier, built from opening balance, posted Stock In bills,
// payments and debit/credit notes. Nothing here is stored as a balance, so it is always current.
@ActorTypes(ActorType.CLIENT)
@Controller('supplier-khata')
export class SupplierKhataController {
    constructor(
        private khataService: SupplierKhataService,
        private exportService: ExportService,
    ) { }

    private async rows(actor: AuthActor, body: SupplierKhataListDto) {
        const all = await this.khataService.payables(requiredVendorId(actor), body.search);
        return { all, filtered: this.khataService.sortPayables(this.khataService.filterPayables(all, body.status), body.sortBy) };
    }

    @HasPermission('supplier_khata_view')
    @Post('v1/list')
    async list(@Actor() actor: AuthActor, @Body() body: SupplierKhataListDto) {
        const { filtered } = await this.rows(actor, body);
        const page = Number(body.page) || 1;
        const take = Number(body.take) || 10;
        return {
            data: filtered.slice((page - 1) * take, page * take),
            meta: { total: filtered.length, page, last_page: Math.ceil(filtered.length / take) },
        };
    }

    @HasPermission('supplier_khata_view')
    @Post('v1/kpis')
    async kpis(@Actor() actor: AuthActor, @Body() body: SupplierKhataListDto) {
        const { all } = await this.rows(actor, { ...body, status: undefined });
        const sum = (rows: any[], pick: (row: any) => number) => roundAmount(rows.reduce((total, row) => total + pick(row), 0));
        const payable = all.filter((row) => row.balance > 0);
        const overdue = all.filter((row) => row.overdue > 0);
        const advance = all.filter((row) => row.balance < 0);
        return {
            totalPayable: sum(payable, (row) => row.balance),
            payableSuppliers: payable.length,
            totalOverdue: sum(overdue, (row) => row.overdue),
            overdueSuppliers: overdue.length,
            overdueBills: overdue.reduce((total, row) => total + row.overdue_bills, 0),
            totalAdvance: sum(advance, (row) => -row.balance),
            advanceSuppliers: advance.length,
        };
    }

    @HasPermission('supplier_khata_view')
    @Post('export/:format')
    async export(@Actor() actor: AuthActor, @Param('format') format: string, @Body() body: SupplierKhataListDto, @Res() res: Response) {
        const { filtered } = await this.rows(actor, body);
        const columns = [
            { header: 'Supplier', key: 'name', width: 26 },
            { header: 'Phone', key: 'phone', width: 16 },
            { header: 'Terms', key: 'payment_terms_days', width: 10, value: (row: any) => (row.payment_terms_days ? `${row.payment_terms_days} days` : 'Cash') },
            { header: 'Purchases', key: 'purchases', width: 16 },
            { header: 'Paid', key: 'payments', width: 16 },
            { header: 'Balance', key: 'balance', width: 16 },
            { header: 'Overdue', key: 'overdue', width: 16 },
            { header: 'Last Payment', key: 'last_payment_date', width: 16 },
        ];
        if (format === 'pdf') {
            return this.exportService.pdf(res, 'Supplier Khata', columns, filtered);
        }
        return this.exportService.excel(res, 'Supplier Khata', columns, filtered);
    }

    @HasPermission('supplier_khata_view')
    @Get(':supplierId')
    async detail(@Actor() actor: AuthActor, @Param('supplierId') supplierId: number) {
        const { supplier, summary, bills } = await this.khataService.supplierLedger(actor, supplierId);
        // Newest bills first on screen.
        return { supplier, summary, bills: [...bills].reverse() };
    }

    @HasPermission('supplier_khata_view', 'supplier_payments_create', 'supplier_payments_edit')
    @Get(':supplierId/open-bills')
    async openBills(@Actor() actor: AuthActor, @Param('supplierId') supplierId: number) {
        const { summary, bills } = await this.khataService.supplierLedger(actor, supplierId);
        return {
            balance: summary.balance,
            overdue: summary.overdue,
            bills: bills.filter((bill) => bill.kind === 'Purchase'),
        };
    }

    @HasPermission('supplier_khata_view')
    @Post(':supplierId/statement')
    async statement(@Actor() actor: AuthActor, @Param('supplierId') supplierId: number, @Body() body: SupplierStatementDto) {
        return this.khataService.statement(actor, supplierId, body.startDate, body.endDate);
    }

    @HasPermission('supplier_khata_view')
    @Post(':supplierId/statement/export/:format')
    async exportStatement(@Actor() actor: AuthActor, @Param('supplierId') supplierId: number, @Param('format') format: string, @Body() body: SupplierStatementDto, @Res() res: Response) {
        const statement = await this.khataService.statement(actor, supplierId, body.startDate, body.endDate);
        const rows = [
            { date: statement.period.startDate || '', type: statement.opening.label, number: '', description: '', charge: '', less: '', balance: statement.opening.balance },
            ...statement.lines,
            { date: '', type: 'Closing balance', number: '', description: '', charge: statement.totals.charge, less: statement.totals.less, balance: statement.totals.closing },
        ];
        const columns = [
            { header: 'Date', key: 'date', width: 12, value: (row: any) => (row.date ? moment(row.date).format('DD MMM YYYY') : '') },
            { header: 'Type', key: 'type', width: 14 },
            { header: 'Number', key: 'number', width: 16 },
            { header: 'Details', key: 'description', width: 30 },
            { header: 'Bill / Charge (+)', key: 'charge', width: 15, value: (row: any) => row.charge || '' },
            { header: 'Paid / Less (-)', key: 'less', width: 15, value: (row: any) => row.less || '' },
            { header: 'Balance', key: 'balance', width: 15 },
        ];
        const title = `Supplier Statement - ${statement.supplier.name}`;
        if (format === 'pdf') {
            return this.exportService.pdf(res, title, columns, rows);
        }
        return this.exportService.excel(res, title, columns, rows);
    }
}
