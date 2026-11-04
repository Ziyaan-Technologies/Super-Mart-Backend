import { Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, RelationId, UpdateDateColumn } from 'typeorm';
import { Vendor } from 'src/vendor/models/vendor.entity';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { BakeryCategory } from 'src/bakery-category/models/bakery-category.entity';
import { BakeryProductVariant } from './bakery-product-variant.entity';

export enum BakeryUnit {
  PIECE = 'Piece',
  KG = 'Kg',
  BOX = 'Box',
}

@Entity('bakery_products')
export class BakeryProduct {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Vendor)
  @JoinColumn({ name: 'vendor_id' })
  vendor: Vendor;

  @RelationId((product: BakeryProduct) => product.vendor)
  vendor_id: number;

  @ManyToOne(() => Clientstore)
  @JoinColumn({ name: 'clientstore_id' })
  clientstore: Clientstore;

  @RelationId((product: BakeryProduct) => product.clientstore)
  clientstore_id: number;

  @ManyToOne(() => BakeryCategory)
  @JoinColumn({ name: 'category_id' })
  category: BakeryCategory;

  @RelationId((product: BakeryProduct) => product.category)
  category_id: number;

  @Column({ type: 'int', nullable: true })
  number: number;

  @Column()
  name: string;

  @Column({ type: 'enum', enum: BakeryUnit, default: BakeryUnit.PIECE })
  unit: BakeryUnit;

  @Column({ nullable: true })
  image_url: string;

  @Column({ default: true })
  is_active: boolean;

  @OneToMany(() => BakeryProductVariant, (variant) => variant.product)
  variants: BakeryProductVariant[];

  @CreateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)" })
  created_at: Date;

  @UpdateDateColumn({ type: "timestamp", default: () => "CURRENT_TIMESTAMP(6)", onUpdate: "CURRENT_TIMESTAMP(6)" })
  updated_at: Date;

  @DeleteDateColumn()
  public deleted_at: Date;
}
