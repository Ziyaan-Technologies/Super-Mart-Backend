import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, RelationId } from 'typeorm';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { Client } from 'src/client/models/client.entity';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { BakeryCounter } from './bakery-counter.entity';
import { BakeryCounterSession } from './bakery-counter-session.entity';

export enum BakeryCashMoveType {
  IN = 'In',
  OUT = 'Out',
}

@Entity('bakery_cash_moves')
export class BakeryCashMove {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => BakeryCounterSession)
  @JoinColumn({ name: 'session_id' })
  session: BakeryCounterSession;

  @RelationId((move: BakeryCashMove) => move.session)
  session_id: number;

  @ManyToOne(() => BakeryCounter)
  @JoinColumn({ name: 'counter_id' })
  counter: BakeryCounter;

  @RelationId((move: BakeryCashMove) => move.counter)
  counter_id: number;

  @ManyToOne(() => Clientstore)
  @JoinColumn({ name: 'clientstore_id' })
  clientstore: Clientstore;

  @RelationId((move: BakeryCashMove) => move.clientstore)
  clientstore_id: number;

  @Column({ type: 'enum', enum: BakeryCashMoveType })
  type: BakeryCashMoveType;

  @Column()
  reason: string;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  amount: number;

  @Column({ nullable: true })
  note: string;

  @ManyToOne(() => Client)
  @JoinColumn({ name: 'created_by' })
  created_by_client: Client;

  @RelationId((move: BakeryCashMove) => move.created_by_client)
  created_by: number;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;
}
