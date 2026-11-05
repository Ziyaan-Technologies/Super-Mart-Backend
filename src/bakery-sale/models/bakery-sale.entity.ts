import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, RelationId, UpdateDateColumn } from 'typeorm';
import { Vendor } from 'src/vendor/models/vendor.entity';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { Client } from 'src/client/models/client.entity';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { BakeryCounter } from 'src/bakery-counter/models/bakery-counter.entity';
import { BakeryCounterSession } from 'src/bakery-counter/models/bakery-counter-session.entity';
import { BakeryDocumentTotals } from 'src/common/bakery-document.entity';
import { BakerySaleItem } from './bakery-sale-item.entity';

export enum BakeryPaymentMethod {
  CASH = 'Cash',
  CARD = 'Card',
  ONLINE = 'Online',
}

export enum BakeryOrderType {
  DINE_IN = 'Dine-in',
  TAKE_AWAY = 'Take Away',
  DELIVERY = 'Delivery',
}

export enum BakerySaleStatus {
  COMPLETED = 'Completed',
  PARTIALLY_RETURNED = 'Partially Returned',
  RETURNED = 'Returned',
}

@Entity('bakery_sales')
export class BakerySale extends BakeryDocumentTotals {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  bill_number: string;

  @ManyToOne(() => Vendor)
  @JoinColumn({ name: 'vendor_id' })
  vendor: Vendor;

  @RelationId((sale: BakerySale) => sale.vendor)
  vendor_id: number;

  @ManyToOne(() => Clientstore)
  @JoinColumn({ name: 'clientstore_id' })
  clientstore: Clientstore;

  @RelationId((sale: BakerySale) => sale.clientstore)
  clientstore_id: number;

  @ManyToOne(() => BakeryCounter)
  @JoinColumn({ name: 'counter_id' })
  counter: BakeryCounter;

  @RelationId((sale: BakerySale) => sale.counter)
  counter_id: number;

  @ManyToOne(() => BakeryCounterSession)
  @JoinColumn({ name: 'session_id' })
  session: BakeryCounterSession;

  @RelationId((sale: BakerySale) => sale.session)
  session_id: number;

  @ManyToOne(() => Client)
  @JoinColumn({ name: 'cashier_id' })
  cashier: Client;

  @RelationId((sale: BakerySale) => sale.cashier)
  cashier_id: number;

  @Column({ type: 'enum', enum: BakeryOrderType, default: BakeryOrderType.DINE_IN })
  order_type: BakeryOrderType;

  /** Dine-in table the order was placed on (from a pending table order) */
  @Column({ nullable: true })
  table_name: string;

  /** Daily serial number of the dine-in order (1, 2, 3...) */
  @Column({ nullable: true })
  order_serial: number;

  @Column({ type: 'enum', enum: BakeryPaymentMethod, default: BakeryPaymentMethod.CASH })
  payment_method: BakeryPaymentMethod;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  amount_received: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  change_amount: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  paid_amount: number;

  @Column({ type: 'date', nullable: true })
  due_date: string;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  khata_amount: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  refunded_amount: number;

  @Column({ type: 'timestamp', nullable: true })
  edited_at: Date;

  @Column({ nullable: true })
  edited_by: number;

  @Column({ type: 'enum', enum: BakerySaleStatus, default: BakerySaleStatus.COMPLETED })
  status: BakerySaleStatus;

  @OneToMany(() => BakerySaleItem, (item) => item.sale)
  items: BakerySaleItem[];

  @CreateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)" })
  created_at: Date;

  @UpdateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)", onUpdate: "CURRENT_TIMESTAMP(6)" })
  updated_at: Date;
}
