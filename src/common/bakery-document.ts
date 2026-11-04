import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import * as moment from 'moment-timezone';
import { roundAmount, roundQuantity } from './decimal.transformer';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { BillDiscount, calculateBill } from './bill-calculator';
import { BakeryCounter } from 'src/bakery-counter/models/bakery-counter.entity';
import { BakeryCounterSession, BakerySessionStatus } from 'src/bakery-counter/models/bakery-counter-session.entity';
import { ClientType } from 'src/client/models/client.entity';
import { BakeryCashMove, BakeryCashMoveType } from 'src/bakery-counter/models/bakery-cash-move.entity';
import { BakeryProductVariant } from 'src/bakery-product/models/bakery-product-variant.entity';
import { BakeryOrderType, BakeryPaymentMethod, BakerySale, BakerySaleStatus } from 'src/bakery-sale/models/bakery-sale.entity';
import { BakerySaleItem } from 'src/bakery-sale/models/bakery-sale-item.entity';
import { BakeryBillPayment } from 'src/bakery-sale/models/bakery-bill-payment.entity';
import { BakerySaleReturn } from 'src/bakery-sale/models/bakery-sale-return.entity';
import { BakerySaleReturnItem } from 'src/bakery-sale/models/bakery-sale-return-item.entity';
import { BakeryDiscountType } from './bakery-document.entity';

export interface BakeryActor {
    id: number;
    vendor_id: number;
    bakery_counter_id?: number | null;
    client_type?: string | null;
}

export type Granted = Set<string> | null;

export function dayKey(value: Date | string = new Date()) {
    return moment(value).format('YYYY-MM-DD');
}

export function need(granted: Granted, key: string, message: string) {
    if (granted && !granted.has(key)) {
        throw new ForbiddenException(message);
    }
}

export function keptShare(item: { quantity: number; returned_quantity: number }) {
    return item.quantity ? (item.quantity - (item.returned_quantity || 0)) / item.quantity : 0;
}

export function saleProfit(sale: BakerySale) {
    return roundAmount((sale.items || []).reduce((sum, item) => (item.is_charge || item.cost_price === null
        ? sum
        : sum + (item.total - item.cost_price * item.quantity) * keptShare(item)), 0));
}

export async function sessionTotals(manager: EntityManager, session: BakeryCounterSession) {
    const [sales, moves, refunds, khataPayments, duePromises] = await Promise.all([
        manager.query(
            `SELECT payment_method AS method, COUNT(*) AS bills, COALESCE(SUM(total_amount), 0) AS total, COALESCE(SUM(paid_amount), 0) AS paid,
                    COALESCE(SUM(khata_amount), 0) AS khata, COALESCE(SUM(item_discount + bill_discount), 0) AS discounts
             FROM bakery_sales WHERE session_id = ? GROUP BY payment_method`,
            [session.id],
        ),
        manager.query(`SELECT type, COALESCE(SUM(amount), 0) AS amount FROM bakery_cash_moves WHERE session_id = ? GROUP BY type`, [session.id]),
        manager.query(
            `SELECT refund_method AS method, COUNT(*) AS count, COALESCE(SUM(refund_amount - khata_amount), 0) AS amount, COALESCE(SUM(khata_amount), 0) AS khata
             FROM bakery_sale_returns WHERE session_id = ? GROUP BY refund_method`,
            [session.id],
        ),
        manager.query(
            `SELECT method, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amount FROM bakery_bill_payments WHERE session_id = ? GROUP BY method`,
            [session.id],
        ),
        manager.query(
            `SELECT id, bill_number, customer_name, khata_amount, due_date FROM bakery_sales
             WHERE clientstore_id = ? AND khata_amount > 0 AND due_date IS NOT NULL AND due_date <= CURDATE()
             ORDER BY due_date ASC`,
            [session.clientstore_id],
        ),
    ]);
    const byMethod = (method: string) => roundAmount(parseFloat(sales.find((row: any) => row.method === method)?.paid || 0));
    const refundBy = (method: string) => roundAmount(parseFloat(refunds.find((row: any) => row.method === method)?.amount || 0));
    const moved = (type: string) => roundAmount(parseFloat(moves.find((row: any) => row.type === type)?.amount || 0));
    const khataBy = (method: string) => roundAmount(parseFloat(khataPayments.find((row: any) => row.method === method)?.amount || 0));
    const cashSales = byMethod(BakeryPaymentMethod.CASH);
    const cashIn = moved(BakeryCashMoveType.IN);
    const cashOut = moved(BakeryCashMoveType.OUT);
    const cashRefunds = refundBy(BakeryPaymentMethod.CASH);
    const khataCash = khataBy(BakeryPaymentMethod.CASH);
    return {
        bills: sales.reduce((sum: number, row: any) => sum + Number(row.bills), 0),
        sales_total: roundAmount(sales.reduce((sum: number, row: any) => sum + parseFloat(row.total), 0)),
        discounts: roundAmount(sales.reduce((sum: number, row: any) => sum + parseFloat(row.discounts), 0)),
        cash_sales: cashSales,
        card_sales: byMethod(BakeryPaymentMethod.CARD),
        online_sales: byMethod(BakeryPaymentMethod.ONLINE),
        khata_sales: roundAmount(sales.reduce((sum: number, row: any) => sum + parseFloat(row.khata), 0)),
        khata_received: roundAmount(khataPayments.reduce((sum: number, row: any) => sum + parseFloat(row.amount), 0)),
        khata_received_cash: khataCash,
        khata_received_card: khataBy(BakeryPaymentMethod.CARD),
        khata_received_online: khataBy(BakeryPaymentMethod.ONLINE),
        khata_refunds: roundAmount(refunds.reduce((sum: number, row: any) => sum + parseFloat(row.khata), 0)),
        cash_in: cashIn,
        cash_out: cashOut,
        returns: refunds.reduce((sum: number, row: any) => sum + Number(row.count), 0),
        refunds_total: roundAmount(refunds.reduce((sum: number, row: any) => sum + parseFloat(row.amount), 0)),
        cash_refunds: cashRefunds,
        card_refunds: refundBy(BakeryPaymentMethod.CARD),
        online_refunds: refundBy(BakeryPaymentMethod.ONLINE),
        cash_now: roundAmount(session.opening_cash + cashSales + khataCash + cashIn - cashOut - cashRefunds),
        due_promises: duePromises.map((row: any) => ({
            id: row.id,
            bill_number: row.bill_number,
            customer_name: row.customer_name,
            owing: roundAmount(parseFloat(row.khata_amount)),
            due_date: row.due_date,
        })),
    };
}

export async function nextNumber(manager: EntityManager, clientstoreId: number, kind: 'B' | 'R') {
    const shop = await manager.createQueryBuilder(Clientstore, 'shop').setLock('pessimistic_write').where('shop.id = :id', { id: clientstoreId }).getOne();
    const table = kind === 'B' ? 'bakery_sales' : 'bakery_sale_returns';
    const column = kind === 'B' ? 'bill_number' : 'return_number';
    const field = kind === 'B' ? 'last_bill_no' : 'last_return_no';
    const [row] = await manager.query(
        `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(${column}, '-${kind}', -1) AS UNSIGNED)), 0) AS last FROM ${table} WHERE clientstore_id = ?`,
        [clientstoreId],
    );
    const next = Math.max(Number(row.last) || 0, Number((shop as any)[field]) || 0, 1000) + 1;
    await manager.update(Clientstore, shop.id, { [field]: next });
    return `${shop.store_code}-${kind}${next}`;
}

export async function openSession(manager: EntityManager, actor: BakeryActor, counterId: number, openingCash: number, at = new Date()) {
    const counter = await manager.findOne(BakeryCounter, { where: { id: counterId, vendor: { id: actor.vendor_id } } });
    if (!counter || !counter.is_active) {
        throw new NotFoundException('Counter not found');
    }
    if (await manager.findOne(BakeryCounterSession, { where: { counter: { id: counter.id }, status: BakerySessionStatus.OPEN } })) {
        throw new BadRequestException(`${counter.name} is already open`);
    }
    const owner = actor.client_type === ClientType.OWNER;
    const mine: any = { cashier: { id: actor.id }, status: BakerySessionStatus.OPEN };
    if (owner) {
        mine.clientstore = { id: counter.clientstore_id };
    }
    if (await manager.findOne(BakeryCounterSession, { where: mine })) {
        throw new BadRequestException(owner ? 'You already have a counter open in this shop' : 'You already have an open counter. Close it first.');
    }
    if (actor.bakery_counter_id && actor.bakery_counter_id !== counter.id) {
        throw new BadRequestException('You can only open your own counter');
    }
    if (!(Number(openingCash) >= 0)) {
        throw new BadRequestException('Opening cash cannot be negative');
    }
    const session = await manager.save(BakeryCounterSession, {
        vendor: { id: actor.vendor_id },
        clientstore: { id: counter.clientstore_id },
        counter: { id: counter.id },
        cashier: { id: actor.id },
        status: BakerySessionStatus.OPEN,
        opening_cash: roundAmount(Number(openingCash)),
        opened_at: at,
    });
    await manager.update(BakeryCounterSession, session.id, { session_number: `S-${String(session.id).padStart(4, '0')}` });
    return manager.findOne(BakeryCounterSession, { where: { id: session.id } });
}

export async function addCashMove(manager: EntityManager, actorId: number, session: BakeryCounterSession, body: any, at = new Date()) {
    if (session.status !== BakerySessionStatus.OPEN) {
        throw new BadRequestException('This counter is closed');
    }
    const type = body.type === BakeryCashMoveType.IN ? BakeryCashMoveType.IN : BakeryCashMoveType.OUT;
    const amount = roundAmount(Number(body.amount));
    if (!(amount > 0)) {
        throw new BadRequestException('Enter an amount above zero');
    }
    if (!String(body.reason || '').trim()) {
        throw new BadRequestException('Choose a reason');
    }
    if (type === BakeryCashMoveType.OUT && amount > (await sessionTotals(manager, session)).cash_now) {
        throw new BadRequestException('Cash out is more than the cash in the counter');
    }
    const move = await manager.save(BakeryCashMove, {
        session: { id: session.id },
        counter: { id: session.counter_id },
        clientstore: { id: session.clientstore_id },
        type,
        reason: String(body.reason).trim(),
        amount,
        note: body.note?.trim() || null,
        created_by_client: { id: actorId },
        created_at: at,
    });
    return move;
}

export async function closeSession(manager: EntityManager, session: BakeryCounterSession, body: any, at = new Date()) {
    if (session.status !== BakerySessionStatus.OPEN) {
        throw new BadRequestException('This counter is already closed');
    }
    const totals = await sessionTotals(manager, session);
    const counted = Number(body.closing_cash);
    if (body.closing_cash === '' || body.closing_cash === null || body.closing_cash === undefined || !(counted >= 0)) {
        throw new BadRequestException('Enter the cash counted in the counter');
    }
    await manager.update(BakeryCounterSession, session.id, {
        status: BakerySessionStatus.CLOSED,
        expected_cash: totals.cash_now,
        closing_cash: roundAmount(counted),
        cash_difference: roundAmount(counted - totals.cash_now),
        note: body.note?.trim() || null,
        closed_at: at,
    });
    await manager.update(BakeryCounter, session.counter_id, { drawer_cash: roundAmount(counted) });
    return manager.findOne(BakeryCounterSession, { where: { id: session.id } });
}

export function orderType(value: any, fallback = BakeryOrderType.DINE_IN) {
    return Object.values(BakeryOrderType).includes(value) ? (value as BakeryOrderType) : fallback;
}

export const lineKey = (line: any) => `${line.variant_id}|${Number(line.unit_price)}|${line.discount_type || 'percent'}|${Number(line.discount_value) || 0}`;

export async function prepareLines(manager: EntityManager, granted: Granted, shopId: number, lines: any[], approved = new Set<string>()) {
    if (!Array.isArray(lines) || !lines.length) {
        throw new BadRequestException('Add at least one item');
    }
    const variantIds = lines.filter((line) => !line.is_charge).map((line) => Number(line.variant_id)).filter(Boolean);
    const variants = await manager.createQueryBuilder(BakeryProductVariant, 'variant')
        .innerJoinAndSelect('variant.product', 'product')
        .where('variant.id IN (:...ids)', { ids: variantIds.length ? variantIds : [0] })
        .getMany();
    return lines.map((line) => {
        const quantity = roundQuantity(Number(line.quantity));
        if (!(quantity > 0)) {
            throw new BadRequestException(`Quantity of ${line.product_name || 'an item'} must be above zero`);
        }
        const price = roundAmount(Number(line.unit_price));
        if (!(price >= 0)) {
            throw new BadRequestException(`Price of ${line.product_name || 'an item'} cannot be negative`);
        }
        const discount = {
            discount_type: line.discount_type === BakeryDiscountType.AMOUNT ? BakeryDiscountType.AMOUNT : BakeryDiscountType.PERCENT,
            discount_value: Math.max(0, Number(line.discount_value) || 0),
            bill_discount_code: line.bill_discount_code || null,
        };
        if (line.is_charge) {
            if (!String(line.product_name || '').trim()) {
                throw new BadRequestException('Write what the charge is for');
            }
            return { ...discount, product_id: null, variant_id: null, product_name: String(line.product_name).trim(), variant_name: '', image_url: null, quantity, unit_price: price, original_price: price, cost_price: null, unit: 'Piece', is_charge: true };
        }
        const variant = variants.find((row) => row.id === Number(line.variant_id));
        if (!variant || variant.product.clientstore_id !== shopId || !variant.product.is_active || !variant.is_active) {
            throw new BadRequestException(`${line.product_name || 'An item'} is not in this shop`);
        }
        const product = variant.product;
        const trusted = !granted || approved.has(lineKey(line));
        if (!trusted && price !== variant.sale_price) need(granted, 'pos_price_edit', 'You cannot change prices');
        if (!trusted && price < variant.cost_price) need(granted, 'pos_below_cost', `${product.name} ${variant.name} is below its cost`);
        if (!trusted && discount.discount_value > 0) need(granted, 'pos_item_discount', 'You cannot give item discounts');
        return {
            ...discount,
            product_id: product.id,
            variant_id: variant.id,
            product_name: product.name,
            variant_name: variant.name,
            image_url: product.image_url,
            quantity,
            unit_price: price,
            original_price: variant.sale_price,
            cost_price: variant.cost_price,
            unit: product.unit || 'Piece',
            is_charge: false,
        };
    });
}

export function documentLines(lines: any[], discounts: BillDiscount[]) {
    const bill = calculateBill(lines, discounts);
    return { bill, items: lines.map((line, index) => ({ ...line, ...bill.lines[index] })) };
}

export function cleanDiscounts(value: any): BillDiscount[] {
    return (Array.isArray(value) ? value : []).map((discount) => ({
        code: String(discount.code),
        type: discount.type === 'amount' ? 'amount' : 'percent',
        value: Number(discount.value) || 0,
    }));
}

export async function createSale(manager: EntityManager, actor: BakeryActor, body: any, options: { granted: Granted; at?: Date }) {
    const { granted } = options;
    const session = await manager.findOne(BakeryCounterSession, { where: { id: Number(body.session_id) } });
    if (!session || session.status !== BakerySessionStatus.OPEN) {
        throw new BadRequestException('Open a counter before making a bill');
    }
    if (granted && session.cashier_id !== actor.id && !granted.has('pos_any_counter')) {
        throw new ForbiddenException('This counter is opened by someone else');
    }
    const discounts = cleanDiscounts(body.bill_discounts);
    if (discounts.some((discount) => discount.value > 0)) {
        need(granted, 'pos_bill_discount', 'You cannot give bill discounts');
    }
    const lines = await prepareLines(manager, granted, session.clientstore_id, body.lines);
    const { bill, items } = documentLines(lines, discounts);
    const method = Object.values(BakeryPaymentMethod).includes(body.payment_method) ? body.payment_method : BakeryPaymentMethod.CASH;
    const dueDate = String(body.due_date || '').trim() || null;
    const payLater = !!dueDate || body.paid_amount !== undefined;
    const paid = payLater
        ? roundAmount(Math.min(Math.max(Number(body.paid_amount) || 0, 0), bill.total))
        : bill.total;
    const khata = roundAmount(bill.total - paid);
    if (khata > 0) {
        need(granted, 'pos_pay_later', 'You cannot take a bill without full payment');
        if (!String(body.customer_name || '').trim()) {
            throw new BadRequestException('Enter the customer name for a pay later bill');
        }
        if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
            throw new BadRequestException('The promised date is not a valid date');
        }
    }
    const received = method === BakeryPaymentMethod.CASH ? roundAmount(Number(body.amount_received ?? paid)) : paid;
    if (method === BakeryPaymentMethod.CASH && received < paid) {
        throw new BadRequestException('Cash received is less than the amount being paid');
    }
    const sale = await manager.save(BakerySale, {
        bill_number: await nextNumber(manager, session.clientstore_id, 'B'),
        vendor: { id: session.vendor_id },
        clientstore: { id: session.clientstore_id },
        counter: { id: session.counter_id },
        session: { id: session.id },
        cashier: { id: actor.id },
        order_type: orderType(body.order_type),
        customer_name: body.customer_name?.trim() || null,
        customer_phone: body.customer_phone?.trim() || null,
        note: body.note?.trim() || null,
        bill_discounts: bill.discounts,
        subtotal: bill.subtotal,
        item_discount: bill.item_discount,
        bill_discount: bill.bill_discount,
        total_amount: bill.total,
        payment_method: method,
        amount_received: received,
        change_amount: roundAmount(received - paid),
        paid_amount: paid,
        khata_amount: khata,
        due_date: khata > 0 ? dueDate : null,
        refunded_amount: 0,
        status: BakerySaleStatus.COMPLETED,
        ...(options.at ? { created_at: options.at } : {}),
    });
    await manager.save(BakerySaleItem, items.map((item) => ({ ...item, sale: { id: sale.id }, returned_quantity: 0 })));
    return sale.id;
}

/**
 * Re-make a bill from the lines sent in, keeping its number, counter and date.
 * Only while the counter that made it is still open, and only before anything
 * else has happened to it, so no closed day is ever rewritten.
 */
export async function editSale(manager: EntityManager, actor: BakeryActor, saleId: number, body: any, options: { granted: Granted }) {
    const { granted } = options;
    const sale = await manager.createQueryBuilder(BakerySale, 'sale').setLock('pessimistic_write').where('sale.id = :saleId', { saleId }).getOne();
    if (!sale) {
        throw new NotFoundException('Bill not found');
    }
    const session = await manager.findOne(BakeryCounterSession, { where: { id: sale.session_id } });
    if (granted && session?.status === BakerySessionStatus.OPEN && session.cashier_id !== actor.id && !granted.has('pos_any_counter')) {
        throw new ForbiddenException('This counter is opened by someone else');
    }
    if (sale.status !== BakerySaleStatus.COMPLETED || sale.refunded_amount > 0) {
        throw new BadRequestException('This bill has a return on it, so it cannot be changed');
    }
    const shopId = sale.clientstore_id;
    const [{ later }] = await manager.query('SELECT COALESCE(SUM(amount), 0) AS later FROM bakery_bill_payments WHERE sale_id = ?', [sale.id]);
    const paidLater = roundAmount(parseFloat(later) || 0);
    const old = await manager.find(BakerySaleItem, { where: { sale: { id: sale.id } } });
    await manager.delete(BakerySaleItem, { sale: { id: sale.id } });
    const discounts = cleanDiscounts(body.bill_discounts);
    if (discounts.some((discount) => discount.value > 0)) {
        need(granted, 'pos_bill_discount', 'You cannot give bill discounts');
    }
    const lines = await prepareLines(manager, granted, shopId, body.lines);
    const { bill, items } = documentLines(lines, discounts);
    if (bill.total < paidLater) {
        throw new BadRequestException(`${paidLater} has already been received on this bill later, so the new total cannot be less than that`);
    }
    const method = Object.values(BakeryPaymentMethod).includes(body.payment_method) ? body.payment_method : sale.payment_method;
    const dueDate = String(body.due_date || '').trim() || null;
    const payLater = !!dueDate || body.paid_amount !== undefined;
    const counterShare = roundAmount(bill.total - paidLater);
    const paid = payLater
        ? roundAmount(Math.min(Math.max(Number(body.paid_amount) || 0, 0), counterShare))
        : counterShare;
    const khata = roundAmount(counterShare - paid);
    if (khata > 0) {
        need(granted, 'pos_pay_later', 'You cannot take a bill without full payment');
        if (!String(body.customer_name || '').trim()) {
            throw new BadRequestException('Enter the customer name for a pay later bill');
        }
        if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
            throw new BadRequestException('The promised date is not a valid date');
        }
    }
    const received = method === BakeryPaymentMethod.CASH ? roundAmount(Number(body.amount_received ?? paid)) : paid;
    if (method === BakeryPaymentMethod.CASH && received < paid) {
        throw new BadRequestException('Cash received is less than the amount being paid');
    }
    await manager.update(BakerySale, sale.id, {
        bill_discounts: bill.discounts as any,
        order_type: orderType(body.order_type, sale.order_type),
        customer_name: body.customer_name?.trim() || null,
        customer_phone: body.customer_phone?.trim() || null,
        note: body.note?.trim() || null,
        subtotal: bill.subtotal,
        item_discount: bill.item_discount,
        bill_discount: bill.bill_discount,
        total_amount: bill.total,
        payment_method: method,
        amount_received: received,
        change_amount: roundAmount(received - paid),
        paid_amount: paid,
        khata_amount: khata,
        due_date: khata > 0 ? dueDate : null,
        edited_at: new Date(),
        edited_by: actor.id,
    });
    await manager.save(BakerySaleItem, items.map((item) => ({ ...item, sale: { id: sale.id }, returned_quantity: 0 })));
    return sale.id;
}

/** throw a bill away: the money leaves the counter with it */
export async function deleteSale(manager: EntityManager, actor: BakeryActor, saleId: number, options: { granted: Granted }) {
    const sale = await manager.createQueryBuilder(BakerySale, 'sale').setLock('pessimistic_write').where('sale.id = :saleId', { saleId }).getOne();
    if (!sale) {
        throw new NotFoundException('Bill not found');
    }
    // money taken against the bill must stay on the books, so that one is refused
    if (await manager.count(BakeryBillPayment, { where: { sale: { id: sale.id } } })) {
        throw new BadRequestException('A payment has been taken against this bill, so it cannot be deleted. Return it instead.');
    }
    const items = await manager.find(BakerySaleItem, { where: { sale: { id: sale.id } } });
    const returns = await manager.find(BakerySaleReturn, { where: { sale: { id: sale.id } } });
    for (const saleReturn of returns) {
        await manager.delete(BakerySaleReturnItem, { sale_return: { id: saleReturn.id } });
    }
    await manager.delete(BakerySaleReturn, { sale: { id: sale.id } });
    await manager.delete(BakerySale, sale.id);
    return sale.bill_number;
}

export async function returnSale(manager: EntityManager, actor: BakeryActor, saleId: number, session: BakeryCounterSession | null, body: any, at = new Date()) {
    const sale = await manager.createQueryBuilder(BakerySale, 'sale').setLock('pessimistic_write').where('sale.id = :saleId', { saleId }).getOne();
    if (!sale) {
        throw new NotFoundException('Bill not found');
    }
    if (sale.status === BakerySaleStatus.RETURNED) {
        throw new BadRequestException('Everything on this bill has already been returned');
    }
    if (!session || session.status !== BakerySessionStatus.OPEN || session.clientstore_id !== sale.clientstore_id) {
        throw new BadRequestException('Open your counter in this shop before making a return');
    }
    const method = Object.values(BakeryPaymentMethod).includes(body.refund_method) ? body.refund_method : BakeryPaymentMethod.CASH;
    const reason = String(body.reason || '').trim();
    if (!reason) {
        throw new BadRequestException('Enter the reason for the return');
    }
    const requested = new Map<number, number>();
    (Array.isArray(body.items) ? body.items : []).forEach((line: any) => {
        const quantity = roundQuantity(Number(line.quantity) || 0);
        if (quantity > 0) requested.set(Number(line.sale_item_id), roundQuantity((requested.get(Number(line.sale_item_id)) || 0) + quantity));
    });
    if (!requested.size) {
        throw new BadRequestException('Enter the quantity being returned');
    }
    const items = await manager.find(BakerySaleItem, { where: { sale: { id: sale.id } } });
    const lines: { item: BakerySaleItem; quantity: number; refund: number }[] = [];
    requested.forEach((quantity, itemId) => {
        const item = items.find((row) => row.id === itemId);
        if (!item) {
            throw new BadRequestException('A returned line does not belong to this bill');
        }
        const returnable = roundQuantity(item.quantity - (item.returned_quantity || 0));
        if (quantity > returnable) {
            throw new BadRequestException(`${item.product_name} ${item.variant_name}: only ${returnable} can still be returned`);
        }
        lines.push({ item, quantity, refund: roundAmount(item.total * quantity / item.quantity) });
    });
    const refund = roundAmount(lines.reduce((sum, line) => sum + line.refund, 0));
    const khataBack = 0;
    const moneyBack = roundAmount(refund - khataBack);
    if (method === BakeryPaymentMethod.CASH && moneyBack > (await sessionTotals(manager, session)).cash_now) {
        throw new BadRequestException('Not enough cash in your counter for this refund');
    }
    for (const { item, quantity } of lines) {
        item.returned_quantity = roundQuantity((item.returned_quantity || 0) + quantity);
        await manager.update(BakerySaleItem, item.id, { returned_quantity: item.returned_quantity });
    }
    const saleReturn = await manager.save(BakerySaleReturn, {
        return_number: await nextNumber(manager, sale.clientstore_id, 'R'),
        sale: { id: sale.id },
        clientstore: { id: sale.clientstore_id },
        counter: { id: session.counter_id },
        session: { id: session.id },
        processed_by_client: { id: actor.id },
        refund_method: method,
        reason,
        refund_amount: refund,
        khata_amount: khataBack,
        created_at: at,
    });
    await manager.save(BakerySaleReturnItem, lines.map(({ item, quantity, refund: amount }) => ({
        sale_return: { id: saleReturn.id },
        sale_item_id: item.id,
        product_name: item.product_name,
        variant_name: item.variant_name,
        quantity,
        unit_price: item.unit_price,
        refund_amount: amount,
    })));
    const fullyReturned = items.every((item) => (item.returned_quantity || 0) >= item.quantity);
    await manager.update(BakerySale, sale.id, {
        refunded_amount: roundAmount(sale.refunded_amount + refund),
        khata_amount: roundAmount(sale.khata_amount - khataBack),
        status: fullyReturned ? BakerySaleStatus.RETURNED : BakerySaleStatus.PARTIALLY_RETURNED,
    });
    return saleReturn.id;
}

export async function payBill(manager: EntityManager, actor: BakeryActor, saleId: number, session: BakeryCounterSession | null, body: any, at = new Date()) {
    const sale = await manager.createQueryBuilder(BakerySale, 'sale').setLock('pessimistic_write').where('sale.id = :saleId', { saleId }).getOne();
    if (!sale) {
        throw new NotFoundException('Bill not found');
    }
    const owing = roundAmount(sale.khata_amount);
    if (owing <= 0) {
        throw new BadRequestException('This bill is already paid');
    }
    const amount = roundAmount(Number(body.amount) || 0);
    if (amount <= 0) {
        throw new BadRequestException('Enter the amount being paid');
    }
    if (amount > owing) {
        throw new BadRequestException(`Only ${owing} is left on this bill`);
    }
    const open = session && session.status === BakerySessionStatus.OPEN && session.clientstore_id === sale.clientstore_id ? session : null;
    const method = Object.values(BakeryPaymentMethod).includes(body.method) ? body.method : BakeryPaymentMethod.CASH;
    await manager.save(BakeryBillPayment, {
        sale: { id: sale.id },
        vendor: { id: sale.vendor_id },
        clientstore: { id: sale.clientstore_id },
        counter: open ? { id: open.counter_id } : null,
        session: open ? { id: open.id } : null,
        amount,
        method,
        note: body.note?.trim() || null,
        received_by_client: { id: actor.id },
        created_at: at,
    });
    await manager.update(BakerySale, sale.id, {
        khata_amount: roundAmount(owing - amount),
        due_date: roundAmount(owing - amount) > 0 ? sale.due_date : null,
    });
    return sale.id;
}

export async function removeBillPayment(manager: EntityManager, saleId: number, paymentId: number) {
    const sale = await manager.createQueryBuilder(BakerySale, 'sale').setLock('pessimistic_write').where('sale.id = :saleId', { saleId }).getOne();
    if (!sale) {
        throw new NotFoundException('Bill not found');
    }
    const payment = await manager.findOne(BakeryBillPayment, { where: { id: paymentId, sale: { id: sale.id } } });
    if (!payment) {
        throw new NotFoundException('Payment not found');
    }
    await manager.delete(BakeryBillPayment, payment.id);
    await manager.update(BakerySale, sale.id, { khata_amount: roundAmount(sale.khata_amount + payment.amount) });
    return sale.id;
}

export function paymentState(sale: { total_amount: number; paid_amount: number; khata_amount: number; due_date?: string | null; refunded_amount?: number }) {
    const owing = roundAmount(sale.khata_amount);
    const settled = roundAmount(sale.total_amount - owing);
    if (owing <= 0) {
        return { state: 'Paid', owing: 0, settled, days_late: 0, due_today: false };
    }
    const due = sale.due_date ? moment(sale.due_date).endOf('day') : null;
    const late = due && moment().isAfter(due) ? moment().startOf('day').diff(moment(sale.due_date).startOf('day'), 'days') : 0;
    return {
        state: late > 0 ? 'Overdue' : (settled > 0 ? 'Partly paid' : 'Pending'),
        owing,
        settled,
        days_late: late,
        due_today: !!due && moment().isSame(moment(sale.due_date), 'day'),
    };
}

export function brief(client: any) {
    return client ? { id: client.id, full_name: client.full_name } : null;
}

export function vendorView(vendor: any) {
    if (!vendor) return null;
    return {
        id: vendor.id,
        business_name: vendor.business_name,
        country: vendor.country ? { id: vendor.country.id, name: vendor.country.name, currency_symbol: vendor.country.currency_symbol, currency_short_name: vendor.country.currency_short_name } : null,
    };
}

export function shopView(shop: any) {
    if (!shop) return null;
    return {
        id: shop.id,
        store_name: shop.store_name,
        store_code: shop.store_code,
        store_type: shop.store_type,
        address: shop.address,
        store_phone: shop.store_phone,
        store_phones: shop.store_phones || [],
        image_url: shop.image_url,
        is_active: shop.is_active,
    };
}

