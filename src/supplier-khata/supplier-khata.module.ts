import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SupplierModule } from 'src/supplier/supplier.module';
import { BankModule } from 'src/bank/bank.module';
import { Supplier } from 'src/supplier/models/supplier.entity';
import { GoodsReceipt } from 'src/goods-receipt/models/goods-receipt.entity';
import { SupplierKhataController } from './supplier-khata.controller';
import { SupplierTransactionController } from './supplier-transaction.controller';
import { SupplierKhataService } from './supplier-khata.service';
import { SupplierTransaction } from './models/supplier-transaction.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([SupplierTransaction, GoodsReceipt, Supplier], 'MainConnection'),
    SupplierModule,
    BankModule,
  ],
  controllers: [SupplierKhataController, SupplierTransactionController],
  providers: [SupplierKhataService],
})
export class SupplierKhataModule { }
