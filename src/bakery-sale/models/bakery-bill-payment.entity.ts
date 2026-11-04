import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, RelationId } from 'typeorm';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { Client } from 'src/client/models/client.entity';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { Vendor } from 'src/vendor/models/vendor.entity';
import { BakeryCounter } from 'src/bakery-counter/models/bakery-counter.entity';
import { BakeryCounterSession } from 'src/bakery-counter/models/bakery-counter-session.entity';
import { BakeryPaymentMethod, BakerySale } from './bakery-sale.entity';

@Entity('bakery_bill_payments')
export class BakeryBillPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => BakerySale, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  sale: BakerySale;

  @RelationId((payment: BakeryBillPayment) => payment.sale)
  sale_id: number;

  @ManyToOne(() => Vendor, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vendor_id' })
  vendor: Vendor;

  @RelationId((payment: BakeryBillPayment) => payment.vendor)
  vendor_id: number;

  @ManyToOne(() => Clientstore, { nullable: true })
  @JoinColumn({ name: 'clientstore_id' })
  clientstore: Clientstore;

  @RelationId((payment: BakeryBillPayment) => payment.clientstore)
  clientstore_id: number;

  @ManyToOne(() => BakeryCounter, { nullable: true })
  @JoinColumn({ name: 'counter_id' })
  counter: BakeryCounter;

  @RelationId((payment: BakeryBillPayment) => payment.counter)
  counter_id: number;

  @ManyToOne(() => BakeryCounterSession, { nullable: true })
  @JoinColumn({ name: 'session_id' })
  session: BakeryCounterSession;

  @RelationId((payment: BakeryBillPayment) => payment.session)
  session_id: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  amount: number;

  @Column({ type: 'enum', enum: BakeryPaymentMethod, default: BakeryPaymentMethod.CASH })
  method: BakeryPaymentMethod;

  @Column({ type: 'text', nullable: true })
  note: string;

  @ManyToOne(() => Client, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'received_by' })
  received_by_client: Client;

  @RelationId((payment: BakeryBillPayment) => payment.received_by_client)
  received_by: number;

  @CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP(6)' })
  created_at: Date;
}
