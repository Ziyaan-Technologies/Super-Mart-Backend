import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, RelationId } from 'typeorm';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { Client } from 'src/client/models/client.entity';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { BakeryCounter } from 'src/bakery-counter/models/bakery-counter.entity';
import { BakeryCounterSession } from 'src/bakery-counter/models/bakery-counter-session.entity';
import { BakeryPaymentMethod, BakerySale } from './bakery-sale.entity';
import { BakerySaleReturnItem } from './bakery-sale-return-item.entity';

@Entity('bakery_sale_returns')
export class BakerySaleReturn {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  return_number: string;

  @ManyToOne(() => BakerySale)
  @JoinColumn({ name: 'sale_id' })
  sale: BakerySale;

  @RelationId((row: BakerySaleReturn) => row.sale)
  sale_id: number;

  @ManyToOne(() => Clientstore)
  @JoinColumn({ name: 'clientstore_id' })
  clientstore: Clientstore;

  @RelationId((row: BakerySaleReturn) => row.clientstore)
  clientstore_id: number;

  @ManyToOne(() => BakeryCounter)
  @JoinColumn({ name: 'counter_id' })
  counter: BakeryCounter;

  @RelationId((row: BakerySaleReturn) => row.counter)
  counter_id: number;

  @ManyToOne(() => BakeryCounterSession)
  @JoinColumn({ name: 'session_id' })
  session: BakeryCounterSession;

  @RelationId((row: BakerySaleReturn) => row.session)
  session_id: number;

  @ManyToOne(() => Client)
  @JoinColumn({ name: 'processed_by' })
  processed_by_client: Client;

  @RelationId((row: BakerySaleReturn) => row.processed_by_client)
  processed_by: number;

  @Column({ type: 'enum', enum: BakeryPaymentMethod, default: BakeryPaymentMethod.CASH })
  refund_method: BakeryPaymentMethod;

  @Column()
  reason: string;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  refund_amount: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  khata_amount: number;

  @OneToMany(() => BakerySaleReturnItem, (item) => item.sale_return)
  items: BakerySaleReturnItem[];

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;
}
