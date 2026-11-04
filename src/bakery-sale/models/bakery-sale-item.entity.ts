import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, RelationId } from 'typeorm';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { BakeryDocumentLine } from 'src/common/bakery-document.entity';
import { BakerySale } from './bakery-sale.entity';

@Entity('bakery_sale_items')
export class BakerySaleItem extends BakeryDocumentLine {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => BakerySale, (sale) => sale.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  sale: BakerySale;

  @RelationId((item: BakerySaleItem) => item.sale)
  sale_id: number;

  @Column({ type: 'decimal', precision: 20, scale: 3, default: 0, transformer: DecimalTransformer })
  returned_quantity: number;
}
