import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { BakeryApi } from 'src/common/bakery-api.decorator';
import { BakeryListDto } from 'src/common/bakery.dto';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { BakerySaleService } from './bakery-sale.service';
import { BakeryTableOrderService } from './bakery-table-order.service';

@BakeryApi()
@ActorTypes(ActorType.CLIENT)
@Controller('bakery')
export class BakerySaleController {
    constructor(private saleService: BakerySaleService, private tableOrderService: BakeryTableOrderService) { }

    // Pending dine-in table orders (Save Pending -> reopen -> Bill)
    @HasPermission('pos_sell')
    @Post('table-orders/v1/list')
    tableOrders(@Actor() actor: AuthActor, @Body() body: any) {
        return this.tableOrderService.list(actor, body.clientstore_id);
    }

    @HasPermission('pos_sell')
    @Post('table-orders')
    createTableOrder(@Actor() actor: AuthActor, @Body() body: any) {
        return this.tableOrderService.create(actor, body);
    }

    @HasPermission('pos_sell')
    @Put('table-orders/:id')
    updateTableOrder(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: any) {
        return this.tableOrderService.update(actor, Number(id), body);
    }

    @HasPermission('pos_sell')
    @Delete('table-orders/:id')
    deleteTableOrder(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.tableOrderService.remove(actor, Number(id));
    }

    @HasPermission('pos_sell')
    @Post('sales')
    create(@Actor() actor: AuthActor, @Body() body: any) {
        return this.saleService.createSale(actor, body);
    }

    @HasPermission('sales_view')
    @Post('sales/v1/list')
    list(@Actor() actor: AuthActor, @Body() body: BakeryListDto) {
        return this.saleService.listSales(actor, body);
    }

    @HasPermission('sales_view')
    @Post('sales/v1/kpis')
    kpis(@Actor() actor: AuthActor, @Body() body: BakeryListDto) {
        return this.saleService.salesKpis(actor, body);
    }

    @HasPermission('sales_view')
    @Get('sales/:id')
    sale(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.saleService.sale(actor, Number(id));
    }

    @HasPermission('sales_payment')
    @Post('sales/:id/payments')
    payBill(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: any) {
        return this.saleService.payBill(actor, Number(id), body);
    }

    @HasPermission('sales_payment')
    @Delete('sales/:id/payments/:paymentId')
    removePayment(@Actor() actor: AuthActor, @Param('id') id: number, @Param('paymentId') paymentId: number) {
        return this.saleService.removePayment(actor, Number(id), Number(paymentId));
    }

    @HasPermission('sales_edit')
    @Put('sales/:id')
    editSale(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: any) {
        return this.saleService.editSale(actor, Number(id), body);
    }

    @HasPermission('sales_delete')
    @Delete('sales/:id')
    deleteSale(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.saleService.deleteSale(actor, Number(id));
    }

    @HasPermission('pos_return')
    @Post('sales/:id/return')
    returnSale(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: any) {
        return this.saleService.returnSale(actor, Number(id), body);
    }
}
