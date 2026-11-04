import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntitySubscriberInterface, InsertEvent } from 'typeorm';
import { Clientstore } from 'src/clientstore/models/clientstore.entity';
import { BusinessType, Vendor } from 'src/vendor/models/vendor.entity';
import { BakeryCounter } from './models/bakery-counter.entity';

@Injectable()
export class BakeryCounterSubscriber implements EntitySubscriberInterface<Clientstore> {
    constructor(@InjectDataSource('MainConnection') dataSource: DataSource) {
        dataSource.subscribers.push(this);
    }

    listenTo() {
        return Clientstore;
    }

    async afterInsert(event: InsertEvent<Clientstore>) {
        const vendorId = event.entity.vendor_id || (event.entity.vendor as any)?.id;
        if (!vendorId) {
            return;
        }
        const vendor = await event.manager.findOne(Vendor, { where: { id: vendorId } });
        if (vendor?.business_type !== BusinessType.BAKERY) {
            return;
        }
        await event.manager.save(BakeryCounter, {
            vendor: { id: vendorId },
            clientstore: { id: event.entity.id },
            name: 'Counter 1',
            description: '',
            drawer_cash: 0,
            is_active: true,
        });
    }
}
