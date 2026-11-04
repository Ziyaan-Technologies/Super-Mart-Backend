import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { Client } from 'src/client/models/client.entity';
import { RoleModule } from 'src/role/role.module';
import { BakeryCounterSession } from 'src/bakery-counter/models/bakery-counter-session.entity';
import { BakeryAccessService } from './bakery-access.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Clientstore, Client, BakeryCounterSession], 'MainConnection'),
    RoleModule,
  ],
  providers: [BakeryAccessService],
  exports: [BakeryAccessService]
})
export class BakeryAccessModule { }
