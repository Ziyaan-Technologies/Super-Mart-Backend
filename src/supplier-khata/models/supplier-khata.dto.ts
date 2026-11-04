import { PartialType } from '@nestjs/mapped-types';
import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { VendorScopedListDto } from 'src/common/list-query';
import { SupplierPaymentMethod, SupplierTransactionType } from './supplier-transaction.entity';

export class SupplierTransactionCreateDto {
    @IsInt()
    supplier_id: number;

    @IsEnum(SupplierTransactionType)
    type: SupplierTransactionType;

    @IsDateString()
    transaction_date: string;

    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0.01)
    amount: number;

    @IsOptional()
    @IsEnum(SupplierPaymentMethod)
    method: SupplierPaymentMethod | null;

    @IsOptional()
    @IsInt()
    bank_id: number | null;

    @IsOptional()
    @IsString()
    reference: string;

    @IsOptional()
    @IsInt()
    goods_receipt_id: number | null;

    @IsOptional()
    @IsString()
    note: string;
}

export class SupplierTransactionUpdateDto extends PartialType(SupplierTransactionCreateDto) { }

export class SupplierTransactionListDto extends VendorScopedListDto {
    supplier_id?: number;
    type?: SupplierTransactionType;
    method?: SupplierPaymentMethod;
}

// status: 'Payable' | 'Overdue' | 'Advance' | 'Settled'
export class SupplierKhataListDto extends VendorScopedListDto { }

export class SupplierStatementDto {
    startDate?: string;
    endDate?: string;
}
