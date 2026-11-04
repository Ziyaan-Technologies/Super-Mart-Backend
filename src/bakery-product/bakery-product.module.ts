import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BakeryAccessModule } from 'src/bakery-access/bakery-access.module';
import { BakeryCategory } from 'src/bakery-category/models/bakery-category.entity';
import { BakeryProductController } from './bakery-product.controller';
import { BakeryProductService } from './bakery-product.service';
import { BakeryProduct } from './models/bakery-product.entity';
import { BakeryProductVariant } from './models/bakery-product-variant.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([BakeryProduct, BakeryProductVariant, BakeryCategory], 'MainConnection'),
    BakeryAccessModule,
  ],
  controllers: [BakeryProductController],
  providers: [BakeryProductService],
  exports: [BakeryProductService]
})
export class BakeryProductModule { }
