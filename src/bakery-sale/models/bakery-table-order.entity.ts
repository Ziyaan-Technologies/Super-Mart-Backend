import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { DecimalTransformer } from 'src/common/decimal.transformer';

/**
 * A Dine-in order that is placed but not paid yet (Save Pending).
 * It holds the bill lines until the table is reopened and billed;
 * billing turns it into a normal bakery_sales bill and removes this row.
 */
@Entity('bakery_table_orders')
@Index(['clientstore_id', 'serial_day'])
export class BakeryTableOrder {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  vendor_id: number;

  @Column()
  clientstore_id: number;

  /** Serial number of the order for the day in this shop: 1, 2, 3... */
  @Column()
  serial_number: number;

  @Column({ type: 'date' })
  serial_day: string;

  @Column({ nullable: true })
  table_name: string;

  @Column({ nullable: true })
  customer_name: string;

  @Column({ nullable: true })
  customer_phone: string;

  @Column({ type: 'json', nullable: true })
  lines: any[];

  @Column({ type: 'json', nullable: true })
  bill_discounts: any[];

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  total_amount: number;

  @Column({ nullable: true })
  created_by: number;

  @Column({ nullable: true })
  updated_by: number;

  @CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP(6)' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP(6)', onUpdate: 'CURRENT_TIMESTAMP(6)' })
  updated_at: Date;
}
