import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BakeryAccessModule } from 'src/bakery-access/bakery-access.module';
import { BakerySaleController } from './bakery-sale.controller';
import { BakerySaleService } from './bakery-sale.service';
import { BakerySale } from './models/bakery-sale.entity';
import { BakerySaleItem } from './models/bakery-sale-item.entity';
import { BakerySaleReturn } from './models/bakery-sale-return.entity';
import { BakerySaleReturnItem } from './models/bakery-sale-return-item.entity';
import { BakeryBillPayment } from './models/bakery-bill-payment.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([BakerySale, BakerySaleItem, BakerySaleReturn, BakerySaleReturnItem, BakeryBillPayment], 'MainConnection'),
    BakeryAccessModule,
  ],
  controllers: [BakerySaleController],
  providers: [BakerySaleService],
  exports: [BakerySaleService]
})
export class BakerySaleModule { }
