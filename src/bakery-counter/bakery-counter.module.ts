import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BakeryAccessModule } from 'src/bakery-access/bakery-access.module';
import { BakerySaleModule } from 'src/bakery-sale/bakery-sale.module';
import { BakerySale } from 'src/bakery-sale/models/bakery-sale.entity';
import { BakerySaleReturn } from 'src/bakery-sale/models/bakery-sale-return.entity';
import { BakeryCounterController } from './bakery-counter.controller';
import { BakeryCounterService } from './bakery-counter.service';
import { BakeryCounterSubscriber } from './bakery-counter.subscriber';
import { BakeryCounter } from './models/bakery-counter.entity';
import { BakeryCounterSession } from './models/bakery-counter-session.entity';
import { BakeryCashMove } from './models/bakery-cash-move.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([BakeryCounter, BakeryCounterSession, BakeryCashMove, BakerySale, BakerySaleReturn], 'MainConnection'),
    BakeryAccessModule,
    BakerySaleModule,
  ],
  controllers: [BakeryCounterController],
  providers: [BakeryCounterService, BakeryCounterSubscriber],
  exports: [BakeryCounterService]
})
export class BakeryCounterModule { }
