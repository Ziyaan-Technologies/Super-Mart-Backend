import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ListQueryDto } from './list-query';

export class BakeryListDto extends ListQueryDto {
    clientstore_id?: number;
    category_id?: number;
    counter_id?: number;
    role_id?: number;
    session_id?: number;
    payment_method?: string;
    order_type?: string;
    balance?: string;
    payment?: string;
}

export class BakeryNamedDto {
    @IsInt()
    clientstore_id: number;

    @IsNotEmpty()
    @IsString()
    name: string;

    @IsOptional()
    @IsString()
    image_url: string;

    @IsOptional()
    @IsInt()
    sort_order: number;

    @IsOptional()
    @IsBoolean()
    is_active: boolean;
}

export class BakeryNamedUpdateDto extends PartialType(BakeryNamedDto) { }
