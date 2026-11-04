import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class BakeryVariantDto {
    @IsOptional()
    @IsInt()
    id: number;

    @IsNotEmpty()
    @IsString()
    name: string;

    @IsOptional()
    @IsString()
    barcode: string;

    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    cost_price: number;

    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    sale_price: number;

    @IsOptional()
    @IsBoolean()
    is_active: boolean;
}

export class BakeryProductDto {
    @IsOptional()
    @IsInt()
    @Min(1)
    number: number | null;

    @IsInt()
    clientstore_id: number;

    @IsNotEmpty()
    @IsString()
    name: string;

    @IsInt()
    category_id: number;

    @IsOptional()
    @IsString()
    unit: string;

    @IsOptional()
    @IsString()
    image_url: string;

    @IsOptional()
    @IsBoolean()
    is_active: boolean;

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => BakeryVariantDto)
    variants: BakeryVariantDto[];
}
