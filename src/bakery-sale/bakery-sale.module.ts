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
import { BakeryTableOrder } from './models/bakery-table-order.entity';
import { BakeryTableOrderService } from './bakery-table-order.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([BakerySale, BakerySaleItem, BakerySaleReturn, BakerySaleReturnItem, BakeryBillPayment, BakeryTableOrder], 'MainConnection'),
    BakeryAccessModule,
  ],
  controllers: [BakerySaleController],
  providers: [BakerySaleService, BakeryTableOrderService],
  exports: [BakerySaleService]
})
export class BakerySaleModule { }
