import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Actor, ActorType, AuthActor } from 'src/common/auth-actor';
import { ActorTypes } from 'src/common/actor-types.decorator';
import { BakeryApi } from 'src/common/bakery-api.decorator';
import { BakeryListDto } from 'src/common/bakery.dto';
import { HasPermission } from 'src/permission/has-permission.decorator';
import { BakerySaleService } from 'src/bakery-sale/bakery-sale.service';
import { BakeryCounterService } from './bakery-counter.service';
import { BakeryCounterDto } from './models/bakery-counter.dto';

@BakeryApi()
@ActorTypes(ActorType.CLIENT)
@Controller('bakery')
export class BakeryCounterController {
    constructor(
        private counterService: BakeryCounterService,
        private saleService: BakerySaleService,
    ) { }

    @HasPermission('counters_view')
    @Post('counters/v1/list')
    list(@Actor() actor: AuthActor, @Body() body: BakeryListDto) {
        return this.counterService.list(actor, body);
    }

    @Get('counters/list')
    dropdown(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number) {
        return this.counterService.dropdown(actor, clientstoreId);
    }

    @Get('counters/mine')
    mine(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number) {
        return this.counterService.mine(actor, clientstoreId);
    }

    @HasPermission('counters_create')
    @Post('counters')
    create(@Actor() actor: AuthActor, @Body() body: BakeryCounterDto) {
        return this.counterService.create(actor, body);
    }

    @HasPermission('counters_edit')
    @Put('counters/:id')
    update(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: Partial<BakeryCounterDto>) {
        return this.counterService.update(actor, Number(id), body);
    }

    @HasPermission('counters_delete')
    @Delete('counters/:id')
    remove(@Actor() actor: AuthActor, @Param('id') id: number) {
        return this.counterService.remove(actor, Number(id));
    }

    @HasPermission('counters_cash_flow')
    @Get('counters/:id/cash-flow')
    cashFlow(@Actor() actor: AuthActor, @Param('id') id: number, @Query('date') date?: string) {
        return this.counterService.cashFlow(actor, Number(id), date);
    }

    @Get('counter-sessions/current')
    current(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number, @Query('session_id') sessionId?: number) {
        return this.counterService.current(actor, clientstoreId, sessionId);
    }

    @HasPermission('counters_open_close')
    @Get('counter-sessions/open-list')
    openSessions(@Actor() actor: AuthActor, @Query('clientstore_id') clientstoreId: number) {
        return this.counterService.openSessions(actor, clientstoreId);
    }

    @Post('counter-sessions/open')
    open(@Actor() actor: AuthActor, @Body() body: { counter_id: number; opening_cash: number }) {
        return this.counterService.open(actor, body);
    }

    @Get('counter-sessions/:id')
    async session(@Actor() actor: AuthActor, @Param('id') id: number) {
        const session = await this.counterService.session(actor, Number(id));
        return {
            ...(await this.counterService.sessionView(session)),
            cash_moves: await this.counterService.cashMoves(session.id),
        };
    }

    @HasPermission('counters_cash_in', 'counters_cash_out')
    @Post('counter-sessions/:id/cash-moves')
    addMove(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: any) {
        return this.counterService.addMove(actor, Number(id), body);
    }

    @HasPermission('counters_open_close')
    @Post('counter-sessions/:id/close')
    close(@Actor() actor: AuthActor, @Param('id') id: number, @Body() body: any) {
        return this.counterService.close(actor, Number(id), body);
    }
}
