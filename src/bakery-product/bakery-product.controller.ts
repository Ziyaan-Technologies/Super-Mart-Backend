import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { BakeryApi } from 'src/common/bakery-api.decorator';
import { BakeryListDto } from 'src/common/bakery.dto';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { BakeryProductService } from './bakery-product.service';
import { BakeryProductDto } from './models/bakery-product.dto';

@BakeryApi()
@ActorTypes(ActorType.CLIENT)
@Controller('bakery')
export class BakeryProductController {
    constructor(private productService: BakeryProductService) { }

    @HasPermission('products_view')
    @Post('products/v1/list')
    list(@Actor() actor: AuthActor, @Body() body: BakeryListDto) {
        return this.productService.listProducts(actor, body);
    }

    @HasPermission('products_view')
    @Post('products/v1/kpis')
    kpis(@Actor() actor: AuthActor, @Body() body: BakeryListDto) {
        return this.productService.productKpis(actor, body);
    }

    @HasPermission('products_view')
    @Get('products/:id')
    product(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.productService.product(actor, Number(id));
    }

    @HasPermission('products_create')
    @Post('products')
    create(@Actor() actor: AuthActor, @Body() body: BakeryProductDto) {
        return this.productService.createProduct(actor, body);
    }

    @HasPermission('products_edit')
    @Put('products/:id')
    update(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: BakeryProductDto) {
        return this.productService.updateProduct(actor, Number(id), body);
    }

    @HasPermission('products_view')
    @Get('products/:id/history')
    history(@Actor() actor: AuthActor, @Param('id') id: number, @Query('variant_id') variantId: number) {
        return this.productService.history(actor, Number(id), variantId);
    }

    @HasPermission('products_delete')
    @Delete('products/:id')
    remove(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.productService.deleteProduct(actor, Number(id));
    }

    @HasPermission('pos_sell')
    @Get('pos/catalog')
    catalog(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number) {
        return this.productService.posCatalog(actor, clientstoreId);
    }
}
