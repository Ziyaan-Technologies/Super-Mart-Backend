import { Module } from '@nestjs/common';
import { BakeryAccessModule } from 'src/bakery-access/bakery-access.module';
import { BakeryCounterModule } from 'src/bakery-counter/bakery-counter.module';
import { BakerySaleModule } from 'src/bakery-sale/bakery-sale.module';
import { BakeryShopController } from './bakery-shop.controller';

@Module({
  imports: [
    BakeryAccessModule,
    BakeryCounterModule,
    BakerySaleModule,
  ],
  controllers: [BakeryShopController],
})
export class BakeryShopModule { }
