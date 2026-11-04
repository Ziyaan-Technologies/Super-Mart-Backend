import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as moment from 'moment-timezone';
import { AbstractService } from 'src/common/abstract.service';
import { AuthActor } from 'src/common/auth-actor';
import { assertVendorAccess } from 'src/common/tenant-scope';
import { documentNumber } from 'src/common/document-number';
import { roundAmount } from 'src/common/decimal.transformer';
import { SupplierService } from 'src/supplier/supplier.service';
import { BankService } from 'src/bank/bank.service';
import { Supplier } from 'src/supplier/models/supplier.entity';
import { GoodsReceipt, GoodsReceiptStatus } from 'src/goods-receipt/models/goods-receipt.entity';
import { SupplierPaymentMethod, SupplierTransaction, SupplierTransactionType, TRANSACTION_PREFIX } from './models/supplier-transaction.entity';
import { SupplierTransactionCreateDto, SupplierTransactionUpdateDto } from './models/supplier-khata.dto';

export interface KhataBill {
    key: string;
    kind: 'Opening Balance' | 'Purchase' | 'Credit Note';
    goods_receipt_id: number | null;
    number: string;
    supplier_invoice_number: string | null;
    date: string;
    due_date: string;
    amount: number;
    paid: number;
    due: number;
    status: 'Paid' | 'Partially Paid' | 'Unpaid';
    overdue_days: number;
}

export interface KhataSummary {
    opening_balance: number;
    purchases: number;
    payments: number;
    debit_notes: number;
    credit_notes: number;
    balance: number;
    advance: number;
    overdue: number;
    overdue_bills: number;
    open_bills: number;
    oldest_due_date: string | null;
    last_payment_date: string | null;
    last_payment_amount: number | null;
}

type BillRow = Pick<GoodsReceipt, 'id' | 'grn_number' | 'supplier_invoice_number' | 'received_date' | 'total_amount' | 'posted_at'> & { supplier_id: number };

const REDUCES = [SupplierTransactionType.PAYMENT, SupplierTransactionType.DEBIT_NOTE];

function day(value: string | Date) {
    return moment(value).format('YYYY-MM-DD');
}

@Injectable()
export class SupplierKhataService extends AbstractService {
    constructor(
        @InjectRepository(SupplierTransaction, 'MainConnection') private readonly transactionRepository: Repository<SupplierTransaction>,
        @InjectRepository(GoodsReceipt, 'MainConnection') private readonly receiptRepository: Repository<GoodsReceipt>,
        @InjectRepository(Supplier, 'MainConnection') private readonly supplierRepository: Repository<Supplier>,
        private supplierService: SupplierService,
        private bankService: BankService,
    ) {
        super(transactionRepository);
    }

    readonly detailRelations = ['supplier', 'bank', 'goods_receipt', 'created_by'];

    // ---------- loading ----------

    private async postedBills(vendorId: number, supplierIds?: number[]): Promise<BillRow[]> {
        const query = this.receiptRepository
            .createQueryBuilder('receipt')
            .select(['receipt.id', 'receipt.grn_number', 'receipt.supplier_invoice_number', 'receipt.received_date', 'receipt.total_amount', 'receipt.posted_at'])
            .addSelect('receipt.supplier_id', 'supplier_id')
            .where('receipt.vendor_id = :vendorId', { vendorId })
            .andWhere('receipt.status = :status', { status: GoodsReceiptStatus.POSTED })
            .andWhere('receipt.supplier_id IS NOT NULL');
        if (supplierIds) {
            if (!supplierIds.length) return [];
            query.andWhere('receipt.supplier_id IN (:...supplierIds)', { supplierIds });
        }
        const { entities, raw } = await query.getRawAndEntities();
        return entities.map((entity, index) => ({ ...entity, supplier_id: Number(raw[index].supplier_id) }));
    }

    private async transactionsFor(vendorId: number, supplierIds?: number[]) {
        if (supplierIds && !supplierIds.length) return [];
        return this.transactionRepository.find({
            where: { vendor: { id: vendorId }, ...(supplierIds ? { supplier: { id: In(supplierIds) } } : {}) },
            order: { transaction_date: 'ASC', id: 'ASC' },
        });
    }

    async accessibleSupplier(actor: AuthActor, supplierId: number): Promise<Supplier> {
        return this.supplierService.accessible(actor, supplierId, ['city']);
    }

    // ---------- the ledger ----------

    // Works out the balance and settles bills: entries linked to a bill go to that bill,
    // everything else (and any excess) pays off the oldest due bills first.
    computeLedger(supplier: Supplier, bills: BillRow[], transactions: SupplierTransaction[], asOf = day(new Date())) {
        const terms = Number(supplier.payment_terms_days) || 0;
        const opening = roundAmount(supplier.opening_balance);
        const items: KhataBill[] = [];
        const byReceipt = new Map<number, KhataBill>();
        const newItem = (data: Partial<KhataBill>): KhataBill => ({
            goods_receipt_id: null, supplier_invoice_number: null, paid: 0, due: 0, status: 'Unpaid', overdue_days: 0, ...data,
        } as KhataBill);

        if (opening > 0) {
            const date = day(supplier.created_at);
            items.push(newItem({ key: 'opening', kind: 'Opening Balance', number: 'Opening Balance', date, due_date: date, amount: opening }));
        }
        for (const bill of bills) {
            const date = day(bill.received_date);
            const item = newItem({
                key: `grn:${bill.id}`, kind: 'Purchase', goods_receipt_id: bill.id, number: bill.grn_number,
                supplier_invoice_number: bill.supplier_invoice_number, date,
                due_date: moment(date).add(terms, 'days').format('YYYY-MM-DD'), amount: roundAmount(bill.total_amount),
            });
            items.push(item);
            byReceipt.set(bill.id, item);
        }

        let pool = opening < 0 ? -opening : 0;
        const summary = { purchases: 0, payments: 0, debit_notes: 0, credit_notes: 0 };
        summary.purchases = roundAmount(bills.reduce((sum, bill) => sum + Number(bill.total_amount), 0));

        for (const row of transactions) {
            const amount = roundAmount(row.amount);
            const linked = row.goods_receipt_id ? byReceipt.get(row.goods_receipt_id) : null;
            if (row.type === SupplierTransactionType.CREDIT_NOTE) {
                summary.credit_notes += amount;
                if (linked) {
                    linked.amount = roundAmount(linked.amount + amount);
                } else {
                    const date = day(row.transaction_date);
                    items.push(newItem({ key: `cn:${row.id}`, kind: 'Credit Note', number: row.transaction_number, date, due_date: date, amount }));
                }
                continue;
            }
            if (row.type === SupplierTransactionType.PAYMENT) summary.payments += amount;
            else summary.debit_notes += amount;
            if (linked) {
                const applied = Math.min(amount, roundAmount(linked.amount - linked.paid));
                linked.paid = roundAmount(linked.paid + Math.max(applied, 0));
                pool += amount - Math.max(applied, 0);
            } else {
                pool += amount;
            }
        }

        items.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
        for (const item of items) {
            const remaining = roundAmount(item.amount - item.paid);
            const applied = Math.min(remaining, pool);
            if (applied > 0) {
                item.paid = roundAmount(item.paid + applied);
                pool = roundAmount(pool - applied);
            }
        }

        let overdue = 0;
        let overdueBills = 0;
        let openBills = 0;
        let oldestDue: string | null = null;
        for (const item of items) {
            item.due = roundAmount(item.amount - item.paid);
            item.status = item.due <= 0 ? 'Paid' : item.paid > 0 ? 'Partially Paid' : 'Unpaid';
            if (item.due > 0) {
                openBills++;
                oldestDue = oldestDue && oldestDue < item.due_date ? oldestDue : item.due_date;
                if (item.due_date < asOf) {
                    item.overdue_days = moment(asOf).diff(moment(item.due_date), 'days');
                    overdue += item.due;
                    overdueBills++;
                }
            }
        }

        const payments = transactions.filter((row) => row.type === SupplierTransactionType.PAYMENT);
        const lastPayment = payments.length
            ? payments.reduce((latest, row) => (row.transaction_date > latest.transaction_date || (row.transaction_date === latest.transaction_date && row.id > latest.id) ? row : latest))
            : null;

        const totals: KhataSummary = {
            opening_balance: opening,
            purchases: summary.purchases,
            payments: roundAmount(summary.payments),
            debit_notes: roundAmount(summary.debit_notes),
            credit_notes: roundAmount(summary.credit_notes),
            balance: roundAmount(opening + summary.purchases + summary.credit_notes - summary.payments - summary.debit_notes),
            advance: roundAmount(pool),
            overdue: roundAmount(overdue),
            overdue_bills: overdueBills,
            open_bills: openBills,
            oldest_due_date: oldestDue,
            last_payment_date: lastPayment ? day(lastPayment.transaction_date) : null,
            last_payment_amount: lastPayment ? lastPayment.amount : null,
        };
        return { summary: totals, bills: items };
    }

    // ---------- payables across suppliers ----------

    async payables(vendorId: number, search?: string) {
        const query = this.supplierRepository.createQueryBuilder('supplier')
            .where('supplier.vendor_id = :vendorId', { vendorId });
        if (search) {
            query.andWhere('(supplier.name LIKE :search OR supplier.contact_person LIKE :search OR supplier.phone LIKE :search)', { search: `%${search}%` });
        }
        const suppliers = await query.orderBy('supplier.name', 'ASC').getMany();
        const ids = suppliers.map((supplier) => supplier.id);
        const [bills, transactions] = await Promise.all([this.postedBills(vendorId, ids), this.transactionsFor(vendorId, ids)]);
        const billsBy = new Map<number, BillRow[]>();
        bills.forEach((bill) => billsBy.set(bill.supplier_id, [...(billsBy.get(bill.supplier_id) || []), bill]));
        const txBy = new Map<number, SupplierTransaction[]>();
        transactions.forEach((row) => txBy.set(row.supplier_id, [...(txBy.get(row.supplier_id) || []), row]));

        return suppliers.map((supplier) => ({
            id: supplier.id,
            name: supplier.name,
            contact_person: supplier.contact_person,
            phone: supplier.phone,
            payment_terms_days: supplier.payment_terms_days,
            is_active: supplier.is_active,
            ...this.computeLedger(supplier, billsBy.get(supplier.id) || [], txBy.get(supplier.id) || []).summary,
        }));
    }

    filterPayables(rows: any[], status?: string) {
        switch (status) {
            case 'Payable': return rows.filter((row) => row.balance > 0);
            case 'Overdue': return rows.filter((row) => row.overdue > 0);
            case 'Advance': return rows.filter((row) => row.balance < 0);
            case 'Settled': return rows.filter((row) => row.balance === 0);
            default: return rows;
        }
    }

    sortPayables(rows: any[], sortBy?: string) {
        const sorted = [...rows];
        if (sortBy === 'Name') return sorted.sort((a, b) => a.name.localeCompare(b.name));
        if (sortBy === 'Overdue') return sorted.sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);
        // Default: who we owe the most first, then by name.
        return sorted.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
    }

    // ---------- one supplier ----------

    async supplierLedger(actor: AuthActor, supplierId: number) {
        const supplier = await this.accessibleSupplier(actor, supplierId);
        const [bills, transactions] = await Promise.all([
            this.postedBills(supplier.vendor_id, [supplier.id]),
            this.transactionsFor(supplier.vendor_id, [supplier.id]),
        ]);
        return { supplier, receipts: bills, transactions, ...this.computeLedger(supplier, bills, transactions) };
    }

    async statement(actor: AuthActor, supplierId: number, startDate?: string, endDate?: string) {
        const { supplier, receipts: bills, transactions, summary } = await this.supplierLedger(actor, supplierId);
        const transactionDetails = transactions.length
            ? await this.transactionRepository.find({ where: { id: In(transactions.map((row) => row.id)) }, relations: ['bank', 'goods_receipt'] })
            : [];
        const detailById = new Map(transactionDetails.map((row) => [row.id, row]));

        const rows: any[] = [
            ...bills.map((bill) => ({
                date: day(bill.received_date),
                order: 0,
                sequence: bill.posted_at ? new Date(bill.posted_at).getTime() : bill.id,
                type: 'Purchase',
                number: bill.grn_number,
                goods_receipt_id: bill.id,
                transaction_id: null,
                description: bill.supplier_invoice_number ? `Supplier invoice ${bill.supplier_invoice_number}` : 'Stock In',
                charge: roundAmount(bill.total_amount),
                less: 0,
            })),
            ...transactions.map((row) => {
                const detail = detailById.get(row.id);
                const parts = [
                    row.method,
                    detail?.bank?.name,
                    row.reference,
                    detail?.goods_receipt ? `against ${detail.goods_receipt.grn_number}` : null,
                    row.note,
                ].filter(Boolean);
                const increases = row.type === SupplierTransactionType.CREDIT_NOTE;
                return {
                    date: day(row.transaction_date),
                    order: increases ? 0 : 1,
                    sequence: row.id,
                    type: row.type,
                    number: row.transaction_number,
                    goods_receipt_id: row.goods_receipt_id || null,
                    transaction_id: row.id,
                    description: parts.join(' · '),
                    charge: increases ? row.amount : 0,
                    less: increases ? 0 : row.amount,
                };
            }),
        ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.sequence - b.sequence);

        const start = startDate ? day(startDate) : null;
        const end = endDate ? day(endDate) : null;
        let running = roundAmount(supplier.opening_balance);
        let brought = running;
        const lines: any[] = [];
        for (const row of rows) {
            running = roundAmount(running + row.charge - row.less);
            if (start && row.date < start) {
                brought = running;
                continue;
            }
            if (end && row.date > end) continue;
            lines.push({ ...row, balance: running });
        }
        const periodCharge = roundAmount(lines.reduce((sum, row) => sum + row.charge, 0));
        const periodLess = roundAmount(lines.reduce((sum, row) => sum + row.less, 0));

        return {
            supplier,
            summary,
            period: { startDate: start, endDate: end },
            opening: { label: start ? 'Balance brought forward' : 'Opening balance', balance: brought },
            lines: lines.map(({ order, sequence, ...line }) => line),
            totals: { charge: periodCharge, less: periodLess, closing: roundAmount(brought + periodCharge - periodLess) },
        };
    }

    // ---------- entries ----------

    async accessible(actor: AuthActor, id: number, relations: string[] = []): Promise<SupplierTransaction> {
        const row = await this.transactionRepository.findOne({ where: { id }, relations });
        if (!row) {
            throw new NotFoundException('Entry not found');
        }
        assertVendorAccess(actor, row.vendor_id);
        return row;
    }

    private async validate(vendorId: number, data: { supplier_id: number; type: SupplierTransactionType; method?: SupplierPaymentMethod | null; bank_id?: number | null; goods_receipt_id?: number | null }) {
        await this.supplierService.assertOwnedByVendor(data.supplier_id, vendorId);
        if (data.type === SupplierTransactionType.PAYMENT && !data.method) {
            throw new BadRequestException('Choose how the payment was made');
        }
        if (data.bank_id) {
            await this.bankService.assertOwnedByVendor(data.bank_id, vendorId);
        }
        if (data.goods_receipt_id) {
            const receipt = await this.receiptRepository.findOne({ where: { id: data.goods_receipt_id } });
            if (!receipt || receipt.vendor_id !== Number(vendorId) || receipt.supplier_id !== Number(data.supplier_id)) {
                throw new BadRequestException('The selected bill does not belong to this supplier');
            }
            if (receipt.status !== GoodsReceiptStatus.POSTED) {
                throw new BadRequestException('Only posted Stock In bills can be settled');
            }
        }
    }

    private clean(type: SupplierTransactionType, body: Partial<SupplierTransactionCreateDto>) {
        const isPayment = type === SupplierTransactionType.PAYMENT;
        return {
            method: isPayment ? body.method : null,
            bank: isPayment && body.bank_id && body.method !== SupplierPaymentMethod.CASH ? { id: body.bank_id } : null,
        };
    }

    async createEntry(actor: AuthActor, vendorId: number, body: SupplierTransactionCreateDto) {
        await this.validate(vendorId, body);
        const extra = this.clean(body.type, body);
        const row = await this.transactionRepository.save({
            vendor: { id: vendorId },
            supplier: { id: body.supplier_id },
            type: body.type,
            transaction_date: body.transaction_date,
            amount: roundAmount(body.amount),
            ...extra,
            reference: body.reference?.trim() || null,
            goods_receipt: body.goods_receipt_id ? { id: body.goods_receipt_id } : null,
            note: body.note?.trim() || null,
            created_by: { id: actor.id },
        } as any);
        await this.transactionRepository.update(row.id, { transaction_number: documentNumber(TRANSACTION_PREFIX[body.type], row.id) });
        return row;
    }

    async updateEntry(row: SupplierTransaction, body: SupplierTransactionUpdateDto) {
        const merged = {
            supplier_id: body.supplier_id ?? row.supplier_id,
            type: body.type ?? row.type,
            method: body.method !== undefined ? body.method : row.method,
            bank_id: body.bank_id !== undefined ? body.bank_id : row.bank_id,
            goods_receipt_id: body.goods_receipt_id !== undefined ? body.goods_receipt_id : row.goods_receipt_id,
        };
        if (merged.type !== row.type) {
            throw new BadRequestException('The entry type cannot be changed. Delete it and add a new one.');
        }
        await this.validate(row.vendor_id, merged);
        const changes: any = { ...this.clean(merged.type, merged) };
        if (body.supplier_id) changes.supplier = { id: body.supplier_id };
        if (body.transaction_date) changes.transaction_date = body.transaction_date;
        if (body.amount !== undefined) changes.amount = roundAmount(body.amount);
        if (body.reference !== undefined) changes.reference = body.reference?.trim() || null;
        if (body.note !== undefined) changes.note = body.note?.trim() || null;
        changes.goods_receipt = merged.goods_receipt_id ? { id: merged.goods_receipt_id } : null;
        await this.transactionRepository.save({ id: row.id, ...changes });
    }
}
