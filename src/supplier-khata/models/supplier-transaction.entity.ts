import { Column, CreateDateColumn, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, RelationId, UpdateDateColumn } from "typeorm";
import { Vendor } from "src/vendor/models/vendor.entity";
import { Supplier } from "src/supplier/models/supplier.entity";
import { GoodsReceipt } from "src/goods-receipt/models/goods-receipt.entity";
import { Bank } from "src/bank/models/bank.entity";
import { Client } from "src/client/models/client.entity";
import { DecimalTransformer } from "src/common/decimal.transformer";

// Payment and Debit Note lower what we owe the supplier; Credit Note raises it.
export enum SupplierTransactionType {
  PAYMENT = 'Payment',
  DEBIT_NOTE = 'Debit Note',
  CREDIT_NOTE = 'Credit Note',
}

export enum SupplierPaymentMethod {
  CASH = 'Cash',
  BANK_TRANSFER = 'Bank Transfer',
  CHEQUE = 'Cheque',
  ONLINE = 'Online',
}

export const TRANSACTION_PREFIX: Record<SupplierTransactionType, string> = {
  [SupplierTransactionType.PAYMENT]: 'SP',
  [SupplierTransactionType.DEBIT_NOTE]: 'DN',
  [SupplierTransactionType.CREDIT_NOTE]: 'CN',
};

@Entity('supplier_transactions')
@Index(['vendor', 'supplier', 'transaction_date'])
export class SupplierTransaction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, nullable: true })
  transaction_number: string;

  @ManyToOne(() => Vendor)
  @JoinColumn({ name: 'vendor_id' })
  vendor: Vendor;

  @RelationId((row: SupplierTransaction) => row.vendor)
  vendor_id: number;

  @ManyToOne(() => Supplier)
  @JoinColumn({ name: 'supplier_id' })
  supplier: Supplier;

  @RelationId((row: SupplierTransaction) => row.supplier)
  supplier_id: number;

  @Column({ type: 'enum', enum: SupplierTransactionType })
  type: SupplierTransactionType;

  @Column({ type: 'date' })
  transaction_date: string;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  amount: number;

  @Column({ type: 'enum', enum: SupplierPaymentMethod, nullable: true })
  method: SupplierPaymentMethod;

  @ManyToOne(() => Bank, { nullable: true })
  @JoinColumn({ name: 'bank_id' })
  bank: Bank;

  @RelationId((row: SupplierTransaction) => row.bank)
  bank_id: number;

  // Cheque number, bank transaction ID or the supplier's note number.
  @Column({ nullable: true })
  reference: string;

  // Optional: the Stock In bill this entry settles. Without it, it settles the oldest bills first.
  @ManyToOne(() => GoodsReceipt, { nullable: true })
  @JoinColumn({ name: 'goods_receipt_id' })
  goods_receipt: GoodsReceipt;

  @RelationId((row: SupplierTransaction) => row.goods_receipt)
  goods_receipt_id: number;

  @Column({ type: 'text', nullable: true })
  note: string;

  @ManyToOne(() => Client, { nullable: true })
  @JoinColumn({ name: 'created_by_id' })
  created_by: Client;

  @CreateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)" })
  created_at: Date;

  @UpdateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)", onUpdate: "CURRENT_TIMESTAMP(6)" })
  updated_at: Date;

  @DeleteDateColumn()
  public deleted_at: Date;
}
