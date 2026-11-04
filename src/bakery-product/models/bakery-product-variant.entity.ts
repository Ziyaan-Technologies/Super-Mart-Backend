import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, RelationId, UpdateDateColumn } from 'typeorm';
import { DecimalTransformer } from 'src/common/decimal.transformer';
import { BakeryProduct } from './bakery-product.entity';

@Entity('bakery_product_variants')
export class BakeryProductVariant {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => BakeryProduct, (product) => product.variants, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: BakeryProduct;

  @RelationId((variant: BakeryProductVariant) => variant.product)
  product_id: number;

  @Column()
  name: string;

  @Column({ nullable: true })
  barcode: string;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  cost_price: number;

  @Column({ type: 'decimal', precision: 20, scale: 2, default: 0, transformer: DecimalTransformer })
  sale_price: number;

  @Column({ default: true })
  is_active: boolean;

  @CreateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)" })
  created_at: Date;

  @UpdateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)", onUpdate: "CURRENT_TIMESTAMP(6)" })
  updated_at: Date;
}
