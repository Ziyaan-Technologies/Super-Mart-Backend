import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AuthActor } from 'src/common/auth-actor';
import { calculateBill } from 'src/common/bill-calculator';
import { cleanDiscounts, dayKey } from 'src/common/bakery-document';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { BakeryAccessService } from 'src/bakery-access/bakery-access.service';
import { BakeryTableOrder } from './models/bakery-table-order.entity';

/** Dine-in orders that are saved as pending and billed later. */
@Injectable()
export class BakeryTableOrderService {
    constructor(
        private access: BakeryAccessService,
        @InjectRepository(BakeryTableOrder, 'MainConnection') private readonly repository: Repository<BakeryTableOrder>,
        @InjectDataSource('MainConnection') private readonly dataSource: DataSource,
    ) { }

    private cleanLines(value: any) {
        const lines = (Array.isArray(value) ? value : []).filter((line) => Number(line?.quantity) > 0);
        if (!lines.length) {
            throw new BadRequestException('Add items to the order first');
        }
        return lines.map(({ key, ...line }: any) => line);
    }

    private cleanTable(value: any) {
        const name = String(value || '').trim().toUpperCase();
        return name || null;
    }

    private async checkTableFree(manager: EntityManager, shopId: number, tableName: string | null, exceptId?: number) {
        if (!tableName) return;
        const query = manager.createQueryBuilder(BakeryTableOrder, 'tableOrder')
            .where('tableOrder.clientstore_id = :shopId', { shopId })
            .andWhere('UPPER(tableOrder.table_name) = :tableName', { tableName });
        if (exceptId) query.andWhere('tableOrder.id <> :exceptId', { exceptId });
        if (await query.getOne()) {
            throw new BadRequestException(`Table ${tableName} already has a pending order. Open it from the tables list.`);
        }
    }

    async list(actor: AuthActor, clientstoreId: any) {
        await this.access.need(actor, 'pos_sell', 'You cannot make bills');
        const shop = await this.access.shop(actor, clientstoreId);
        return this.repository.find({ where: { clientstore_id: shop.id }, order: { serial_day: 'ASC', serial_number: 'ASC' } });
    }

    async find(actor: AuthActor, id: number) {
        const order = await this.repository.findOne({ where: { id } });
        if (!order) throw new NotFoundException('This pending order is no longer open');
        await this.access.shop(actor, order.clientstore_id);
        return order;
    }

    async create(actor: AuthActor, body: any) {
        await this.access.need(actor, 'pos_sell', 'You cannot make bills');
        const shop = await this.access.shop(actor, body.clientstore_id);
        const lines = this.cleanLines(body.lines);
        const discounts = cleanDiscounts(body.bill_discounts);
        const tableName = this.cleanTable(body.table_name);
        const id = await this.dataSource.transaction(async (manager) => {
            // Lock the shop row so two counters never get the same serial number
            await manager.createQueryBuilder(Clientstore, 'shop').setLock('pessimistic_write').where('shop.id = :id', { id: shop.id }).getOne();
            await this.checkTableFree(manager, shop.id, tableName);
            const day = dayKey();
            const [row] = await manager.query(
                'SELECT COALESCE(MAX(serial_number), 0) AS last FROM bakery_table_orders WHERE clientstore_id = ? AND serial_day = ?',
                [shop.id, day],
            );
            const [billed] = await manager.query(
                'SELECT COALESCE(MAX(order_serial), 0) AS last FROM bakery_sales WHERE clientstore_id = ? AND DATE(created_at) = ?',
                [shop.id, day],
            );
            const saved = await manager.save(BakeryTableOrder, {
                vendor_id: actor.vendor_id,
                clientstore_id: shop.id,
                serial_number: Math.max(Number(row.last) || 0, Number(billed.last) || 0) + 1,
                serial_day: day,
                table_name: tableName,
                customer_name: body.customer_name?.trim() || null,
                customer_phone: body.customer_phone?.trim() || null,
                lines,
                bill_discounts: discounts,
                total_amount: calculateBill(lines, discounts).total,
                created_by: actor.id,
                updated_by: actor.id,
            });
            return saved.id;
        });
        return this.repository.findOne({ where: { id } });
    }

    async update(actor: AuthActor, id: number, body: any) {
        await this.access.need(actor, 'pos_sell', 'You cannot make bills');
        const order = await this.find(actor, id);
        const lines = this.cleanLines(body.lines);
        const discounts = cleanDiscounts(body.bill_discounts);
        const tableName = body.table_name === undefined ? order.table_name : this.cleanTable(body.table_name);
        await this.checkTableFree(this.dataSource.manager, order.clientstore_id, tableName, order.id);
        await this.repository.update(order.id, {
            table_name: tableName,
            customer_name: body.customer_name?.trim() || null,
            customer_phone: body.customer_phone?.trim() || null,
            lines,
            bill_discounts: discounts as any[],
            total_amount: calculateBill(lines, discounts).total,
            updated_by: actor.id,
        });
        return this.repository.findOne({ where: { id: order.id } });
    }

    async remove(actor: AuthActor, id: number) {
        await this.access.need(actor, 'pos_sell', 'You cannot make bills');
        const order = await this.find(actor, id);
        await this.repository.delete(order.id);
        return { message: `Order #${order.serial_number}${order.table_name ? ` (Table ${order.table_name})` : ''} deleted` };
    }
}
