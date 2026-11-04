import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, RelationId } from 'typeorm';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { BakerySaleReturn } from './bakery-sale-return.entity';

@Entity('bakery_sale_return_items')
export class BakerySaleReturnItem {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => BakerySaleReturn, (row) => row.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_return_id' })
  sale_return: BakerySaleReturn;

  @RelationId((item: BakerySaleReturnItem) => item.sale_return)
  sale_return_id: number;

  @Column()
  sale_item_id: number;

  @Column()
  product_name: string;

  @Column({ default: '' })
  variant_name: string;

  @Column({ type: 'decimal', precision: 20, scale: 3, default: 0, transformer: DecimalTransformer })
  quantity: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  unit_price: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  refund_amount: number;
}
