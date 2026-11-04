import { Controller, Get, Param, Query } from '@nestjs/common';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { BakeryApi } from 'src/common/bakery-api.decorator';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { BakeryAccessService } from 'src/bakery-access/bakery-access.service';
import { shopView } from 'src/common/bakery-document';
import { BakeryCounterService } from 'src/bakery-counter/bakery-counter.service';
import { BakerySaleService } from 'src/bakery-sale/bakery-sale.service';

@BakeryApi()
@ActorTypes(ActorType.CLIENT)
@Controller('bakery')
export class BakeryShopController {
    constructor(
        private access: BakeryAccessService,
        private counterService: BakeryCounterService,
        private saleService: BakerySaleService,
    ) { }

    @Get('clientstores/list')
    async shops(@Actor() actor: AuthActor) {
        return (await this.access.shops(actor)).map(shopView);
    }

    @HasPermission('shops_view')
    @Get('clientstores/cards')
    async cards(@Actor() actor: AuthActor) {
        const shops = await this.access.shops(actor);
        return Promise.all(shops.map(async (shop) => this.saleService.shopCard(shop, await this.counterService.counterViews(shop.id))));
    }

    @Get('clientstores/:id')
    async shop(@Actor() actor: AuthActor, @Param('id') id: number) {
        return shopView(await this.access.shop(actor, id));
    }

    @HasPermission('home_view')
    @Get('dashboard/summary')
    async dashboard(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number) {
        const shop = await this.access.shop(actor, clientstoreId);
        return this.saleService.dashboard(shop, await this.counterService.counterViews(shop.id));
    }
}
