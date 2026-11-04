import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BakeryAccessModule } from 'src/bakery-access/bakery-access.module';
import { BakeryCategoryController } from './bakery-category.controller';
import { BakeryCategoryService } from './bakery-category.service';
import { BakeryCategory } from './models/bakery-category.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([BakeryCategory], 'MainConnection'),
    BakeryAccessModule,
  ],
  controllers: [BakeryCategoryController],
  providers: [BakeryCategoryService],
  exports: [BakeryCategoryService]
})
export class BakeryCategoryModule { }
