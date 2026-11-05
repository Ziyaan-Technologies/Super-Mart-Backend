import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, Repository, SelectQueryBuilder } from 'typeorm';
import * as moment from 'moment-timezone';
import { AuthActor } from 'src/common/auth-actor';
import { paginateQuery } from 'src/common/document-list';
import { roundAmount } from 'src/common/decimal.transformer';
import { BakeryListDto } from 'src/common/bakery.dto';
import { brief, createSale, dayKey, deleteSale, editSale, payBill, paymentState, removeBillPayment, returnSale, saleProfit, shopView, vendorView } from 'src/common/bakery-document';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { BakeryAccessService } from 'src/bakery-access/bakery-access.service';
import { BakerySale } from './models/bakery-sale.entity';
import { BakerySaleItem } from './models/bakery-sale-item.entity';
import { BakerySaleReturn } from './models/bakery-sale-return.entity';
import { BakeryBillPayment } from './models/bakery-bill-payment.entity';
import { BakeryTableOrder } from './models/bakery-table-order.entity';

@Injectable()
export class BakerySaleService {
    constructor(
        private access: BakeryAccessService,
        @InjectRepository(BakerySale, 'MainConnection') private readonly saleRepository: Repository<BakerySale>,
        @InjectRepository(BakerySaleItem, 'MainConnection') private readonly itemRepository: Repository<BakerySaleItem>,
        @InjectRepository(BakerySaleReturn, 'MainConnection') private readonly returnRepository: Repository<BakerySaleReturn>,
        @InjectRepository(BakeryBillPayment, 'MainConnection') private readonly billPaymentRepository: Repository<BakeryBillPayment>,
        @InjectDataSource('MainConnection') private readonly dataSource: DataSource,
    ) { }

    private saleRelations = ['items', 'cashier', 'counter', 'clientstore', 'vendor', 'vendor.country'];

    async saleView(sale: BakerySale) {
        const [returns, payments] = await Promise.all([
            this.returnRepository.find({ where: { sale: { id: sale.id } }, relations: ['items', 'processed_by_client', 'counter'], order: { id: 'ASC' } }),
            this.billPaymentRepository.find({ where: { sale: { id: sale.id } }, relations: ['received_by_client', 'counter'], order: { id: 'ASC' } }),
        ]);
        const { cashier, counter, clientstore, vendor, session, ...rest } = sale as any;
        const productIds = [...new Set((sale.items || []).map((item) => item.product_id).filter(Boolean))];
        const categories = productIds.length
            ? await this.dataSource.query(
                `SELECT product.id AS product_id, category.id AS category_id, category.name AS category_name, category.sort_order AS category_order
                 FROM bakery_products product LEFT JOIN bakery_categories category ON category.id = product.category_id
                 WHERE product.id IN (?)`,
                [productIds],
            )
            : [];
        const items = [...(sale.items || [])].sort((a, b) => a.id - b.id).map((item) => {
            const row = categories.find((category: any) => Number(category.product_id) === item.product_id);
            return {
                ...item,
                category_id: row?.category_id ? Number(row.category_id) : null,
                category_name: row?.category_name || null,
                category_order: row ? Number(row.category_order) || 0 : 0,
            };
        });
        return {
            ...rest,
            items,
            cashier: brief(cashier),
            counter: counter ? { id: counter.id, name: counter.name } : null,
            clientstore: shopView(clientstore),
            vendor: vendorView(vendor),
            item_count: roundAmount(items.reduce((sum, item) => sum + item.quantity, 0)),
            payment: paymentState(sale),
            payments: payments.map(({ received_by_client, counter: payCounter, sale: _, ...row }: any) => ({
                ...row,
                received_by: brief(received_by_client),
                counter: payCounter ? { id: payCounter.id, name: payCounter.name } : null,
            })),
            profit: saleProfit(sale),
            returns: returns.map(({ processed_by_client, counter: returnCounter, sale: _, ...row }: any) => ({
                ...row,
                processed_by_user: brief(processed_by_client),
                counter: returnCounter ? { id: returnCounter.id, name: returnCounter.name } : null,
            })),
        };
    }

    summary(sales: BakerySale[]) {
        const refunds = roundAmount(sales.reduce((sum, sale) => sum + sale.refunded_amount, 0));
        const total = roundAmount(sales.reduce((sum, sale) => sum + sale.total_amount, 0) - refunds);
        return {
            netSales: total,
            refunds,
            returnedBills: sales.filter((sale) => sale.refunded_amount > 0).length,
            bills: sales.length,
            averageBill: sales.length ? roundAmount(total / sales.length) : 0,
            pendingBills: sales.filter((sale) => sale.khata_amount > 0).length,
            pendingAmount: roundAmount(sales.reduce((sum, sale) => sum + sale.khata_amount, 0)),
            dueToday: sales.filter((sale) => sale.khata_amount > 0 && paymentState(sale).due_today).length,
            overdue: sales.filter((sale) => sale.khata_amount > 0 && paymentState(sale).days_late > 0).length,
            discounts: roundAmount(sales.reduce((sum, sale) => sum + sale.item_discount + sale.bill_discount, 0)),
            profit: roundAmount(sales.reduce((sum, sale) => sum + saleProfit(sale), 0)),
            itemsSold: roundAmount(sales.reduce((sum, sale) => sum + (sale.items || []).reduce((count, item) => count + item.quantity - (item.returned_quantity || 0), 0), 0)),
            payments: ['Cash', 'Card', 'Online'].map((method) => ({ method, amount: roundAmount(sales.filter((sale) => sale.payment_method === method).reduce((sum, sale) => sum + sale.total_amount, 0)) })),
        };
    }

    private async saleQuery(actor: AuthActor, body: BakeryListDto) {
        const shop = await this.access.shop(actor, body.clientstore_id);
        const own = await this.access.ownCounterId(actor);
        const query = this.saleRepository.createQueryBuilder('sale')
            .leftJoinAndSelect('sale.items', 'item')
            .leftJoinAndSelect('sale.cashier', 'cashier')
            .leftJoinAndSelect('sale.counter', 'counter')
            .where('sale.clientstore_id = :shopId', { shopId: shop.id });
        if (own !== null) query.andWhere('sale.counter_id = :own', { own });
        if (body.counter_id) query.andWhere('sale.counter_id = :counterId', { counterId: Number(body.counter_id) });
        if (body.payment_method) query.andWhere('sale.payment_method = :method', { method: body.payment_method });
        if (body.order_type) query.andWhere('sale.order_type = :orderType', { orderType: body.order_type });
        if (body.status) query.andWhere('sale.status = :status', { status: body.status });
        if (body.payment === 'Paid') query.andWhere('sale.khata_amount <= 0');
        if (body.payment === 'Pending') query.andWhere('sale.khata_amount > 0');
        if (body.payment === 'Overdue') query.andWhere('sale.khata_amount > 0 AND sale.due_date IS NOT NULL AND sale.due_date < CURDATE()');
        if (body.payment === 'Due today') query.andWhere('sale.khata_amount > 0 AND sale.due_date = CURDATE()');
        this.dateRange(query, 'sale', body);
        if (body.search) {
            query.andWhere('(sale.bill_number LIKE :search OR sale.customer_name LIKE :search OR sale.customer_phone LIKE :search)', { search: `%${body.search}%` });
        }
        return query;
    }

    private dateRange(query: SelectQueryBuilder<any>, alias: string, body: BakeryListDto) {
        if (body.startDate) query.andWhere(`${alias}.created_at >= :startDate`, { startDate: moment(body.startDate).startOf('day').toDate() });
        const end = body.endDate || body.startDate;
        if (end) query.andWhere(`${alias}.created_at <= :endDate`, { endDate: moment(end).endOf('day').toDate() });
    }

    async listSales(actor: AuthActor, body: BakeryListDto) {
        await this.access.need(actor, 'sales_view', 'You cannot see bills');
        const query = (await this.saleQuery(actor, body)).orderBy('sale.id', 'DESC');
        const result = await paginateQuery(query, Number(body.page) || 1, Number(body.take) || 10);
        return { ...result, data: await Promise.all(result.data.map((sale: BakerySale) => this.saleView(sale))) };
    }

    async salesKpis(actor: AuthActor, body: BakeryListDto) {
        await this.access.need(actor, 'sales_view', 'You cannot see bills');
        return this.summary(await (await this.saleQuery(actor, body)).getMany());
    }

    async seeSale(actor: AuthActor, id: number) {
        const sale = await this.saleRepository.findOne({ where: { id }, relations: this.saleRelations });
        if (!sale) throw new NotFoundException('Bill not found');
        await this.access.shop(actor, sale.clientstore_id);
        if (!(await this.access.counterAllowed(actor, sale.counter_id))) {
            throw new ForbiddenException('This bill belongs to another counter');
        }
        return sale;
    }

    async sale(actor: AuthActor, id: number) {
        await this.access.need(actor, 'sales_view', 'You cannot see bills');
        return this.saleView(await this.seeSale(actor, id));
    }

    async createSale(actor: AuthActor, body: any) {
        await this.access.need(actor, 'pos_sell', 'You cannot make bills');
        const granted = await this.access.granted(actor);
        const record = await this.access.record(actor);
        const tableOrderId = Number(body.table_order_id) || null;
        const id = await this.dataSource.transaction(async (manager) => {
            const tableOrder = tableOrderId
                ? await manager.createQueryBuilder(BakeryTableOrder, 'tableOrder').setLock('pessimistic_write').where('tableOrder.id = :id', { id: tableOrderId }).getOne()
                : null;
            if (tableOrderId && !tableOrder) {
                throw new BadRequestException('This table order was already billed or deleted');
            }
            const saleId = await createSale(manager, record, body, { granted });
            if (tableOrder) {
                // The pending dine-in order becomes this bill
                await manager.update(BakerySale, saleId, { table_name: tableOrder.table_name, order_serial: tableOrder.serial_number });
                await manager.delete(BakeryTableOrder, tableOrder.id);
            }
            return saleId;
        });
        return this.saleView(await this.saleRepository.findOne({ where: { id }, relations: this.saleRelations }));
    }

    async editSale(actor: AuthActor, id: number, body: any) {
        await this.access.need(actor, 'sales_edit', 'You cannot change bills');
        await this.seeSale(actor, id);
        const granted = await this.access.granted(actor);
        const record = await this.access.record(actor);
        await this.dataSource.transaction((manager) => editSale(manager, record, id, body, { granted }));
        return this.saleView(await this.saleRepository.findOne({ where: { id }, relations: this.saleRelations }));
    }

    async deleteSale(actor: AuthActor, id: number) {
        await this.access.need(actor, 'sales_delete', 'You cannot delete bills');
        await this.seeSale(actor, id);
        const granted = await this.access.granted(actor);
        const record = await this.access.record(actor);
        const number = await this.dataSource.transaction((manager) => deleteSale(manager, record, id, { granted }));
        return { message: `Bill ${number} deleted` };
    }

    async returnSale(actor: AuthActor, id: number, body: any) {
        await this.access.need(actor, 'pos_return', 'You cannot return bills');
        const sale = await this.seeSale(actor, id);
        const record = await this.access.record(actor);
        const session = await this.access.sessionFor(actor, sale.clientstore_id, body.session_id);
        const returnId = await this.dataSource.transaction((manager) => returnSale(manager, record, sale.id, session, body));
        const view = await this.saleView(await this.saleRepository.findOne({ where: { id: sale.id }, relations: this.saleRelations }));
        return { sale: view, return: view.returns.find((row: any) => row.id === returnId) };
    }

    async payBill(actor: AuthActor, id: number, body: any) {
        await this.access.need(actor, 'sales_payment', 'You cannot take payments on bills');
        const sale = await this.seeSale(actor, id);
        const record = await this.access.record(actor);
        const session = await this.access.sessionFor(actor, sale.clientstore_id, body.session_id);
        await this.dataSource.transaction((manager) => payBill(manager, record, sale.id, session, body));
        return this.saleView(await this.saleRepository.findOne({ where: { id: sale.id }, relations: this.saleRelations }));
    }

    async removePayment(actor: AuthActor, id: number, paymentId: number) {
        await this.access.need(actor, 'sales_payment', 'You cannot take payments on bills');
        const sale = await this.seeSale(actor, id);
        await this.dataSource.transaction((manager) => removeBillPayment(manager, sale.id, paymentId));
        return this.saleView(await this.saleRepository.findOne({ where: { id: sale.id }, relations: this.saleRelations }));
    }

    private shopSales(shopId: number, day: string) {
        return this.saleRepository.find({
            where: { clientstore: { id: shopId }, created_at: Between(moment(day).startOf('day').toDate(), moment(day).endOf('day').toDate()) },
            relations: ['items', 'cashier', 'counter'],
            order: { id: 'DESC' },
        });
    }

    async shopCard(shop: Clientstore, counters: any[]) {
        const sales = await this.shopSales(shop.id, dayKey());
        const [[products]] = await Promise.all([this.dataSource.query('SELECT COUNT(*) AS count FROM bakery_products WHERE clientstore_id = ? AND is_active = 1 AND deleted_at IS NULL', [shop.id])]);
        return {
            ...shopView(shop),
            today: this.summary(sales),
            counters_total: counters.length,
            counters_open: counters.filter((counter) => counter.status === 'Open').length,
            products: Number(products.count),
        };
    }

    async dashboard(shop: Clientstore, counters: any[]) {
        const today = await this.shopSales(shop.id, dayKey());
        const yesterday = await this.shopSales(shop.id, moment().subtract(1, 'day').format('YYYY-MM-DD'));
        const recent = await Promise.all(today.slice(0, 8).map((sale) => this.saleView(sale)));
        const owed = await this.saleRepository.createQueryBuilder('sale')
            .where('sale.clientstore_id = :shopId AND sale.khata_amount > 0', { shopId: shop.id })
            .orderBy('sale.due_date', 'ASC')
            .addOrderBy('sale.id', 'DESC')
            .getMany();
        const duePromises = owed
            .filter((sale) => sale.due_date && moment(sale.due_date).isSameOrBefore(moment(), 'day'))
            .map((sale) => ({
                id: sale.id,
                bill_number: sale.bill_number,
                customer_name: sale.customer_name,
                customer_phone: sale.customer_phone,
                owing: sale.khata_amount,
                due_date: sale.due_date,
                ...paymentState(sale),
            }));
        return {
            payments_due: {
                bills: owed.length,
                total: roundAmount(owed.reduce((sum, sale) => sum + sale.khata_amount, 0)),
                due_today: duePromises.filter((row) => row.days_late === 0).length,
                overdue: duePromises.filter((row) => row.days_late > 0).length,
                list: duePromises.slice(0, 10),
            },
            today: this.summary(today),
            yesterday: this.summary(yesterday),
            counters,
            recent_bills: recent,
        };
    }
}
