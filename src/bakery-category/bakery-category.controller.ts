import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { BakeryApi } from 'src/common/bakery-api.decorator';
import { BakeryListDto, BakeryNamedDto, BakeryNamedUpdateDto } from 'src/common/bakery.dto';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { BakeryCategoryService } from './bakery-category.service';

@BakeryApi()
@ActorTypes(ActorType.CLIENT)
@Controller('bakery/categories')
export class BakeryCategoryController {
    constructor(private categoryService: BakeryCategoryService) { }

    @HasPermission('categories_view')
    @Post('v1/list')
    list(@Actor() actor: AuthActor, @Body() body: BakeryListDto) {
        return this.categoryService.list(actor, body);
    }

    @Get('list')
    dropdown(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number) {
        return this.categoryService.dropdown(actor, clientstoreId);
    }

    @HasPermission('categories_create')
    @Post()
    create(@Actor() actor: AuthActor, @Body() body: BakeryNamedDto) {
        return this.categoryService.create(actor, body);
    }

    @HasPermission('categories_edit')
    @Post('v1/reorder')
    reorder(@Actor() actor: AuthActor, @Body() body: { clientstore_id: number; ids: number[] }) {
        return this.categoryService.reorder(actor, body);
    }

    @HasPermission('categories_edit')
    @Put(':id')
    update(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: BakeryNamedUpdateDto) {
        return this.categoryService.update(actor, Number(id), body);
    }

    @HasPermission('categories_delete')
    @Delete(':id')
    remove(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.categoryService.remove(actor, Number(id));
    }
}
