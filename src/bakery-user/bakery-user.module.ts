import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'src/client/models/client.entity';
import { Permission } from 'src/permission/permission.entity';
import { Role } from 'src/role/role.entity';
import { RoleModule } from 'src/role/role.module';
import { BakeryAccessModule } from 'src/bakery-access/bakery-access.module';
import { BakeryCounter } from 'src/bakery-counter/models/bakery-counter.entity';
import { BakeryCounterSession } from 'src/bakery-counter/models/bakery-counter-session.entity';
import { BakeryUserController } from './bakery-user.controller';
import { BakeryUserService } from './bakery-user.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Role, Permission, Client, BakeryCounter, BakeryCounterSession], 'MainConnection'),
    BakeryAccessModule,
    RoleModule,
  ],
  controllers: [BakeryUserController],
  providers: [BakeryUserService],
  exports: [BakeryUserService]
})
export class BakeryUserModule { }
