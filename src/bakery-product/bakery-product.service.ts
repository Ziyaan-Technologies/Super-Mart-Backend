import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AuthActor } from 'src/common/auth-actor';
import { paginateQuery } from 'src/common/document-list';
import { roundAmount, roundQuantity } from 'src/common/decimal.transformer';
import { BakeryListDto } from 'src/common/bakery.dto';
import { BakeryAccessService } from 'src/bakery-access/bakery-access.service';
import { BakeryCategory } from 'src/bakery-category/models/bakery-category.entity';
import { BakeryProduct, BakeryUnit } from './models/bakery-product.entity';
import { BakeryProductVariant } from './models/bakery-product-variant.entity';
import { BakeryProductDto } from './models/bakery-product.dto';

@Injectable()
export class BakeryProductService {
    constructor(
        private access: BakeryAccessService,
        @InjectRepository(BakeryCategory, 'MainConnection') private readonly categoryRepository: Repository<BakeryCategory>,
        @InjectRepository(BakeryProduct, 'MainConnection') private readonly productRepository: Repository<BakeryProduct>,
        @InjectDataSource('MainConnection') private readonly dataSource: DataSource,
    ) { }

    productView(product: BakeryProduct) {
        const variants = [...(product.variants || [])].sort((a, b) => a.id - b.id);
        return {
            ...product,
            variants,
            category: product.category ? { id: product.category.id, name: product.category.name } : null,
        };
    }

    private productQuery(shopId: number, body: BakeryListDto) {
        const query = this.productRepository.createQueryBuilder('product')
            .leftJoinAndSelect('product.variants', 'variant')
            .leftJoinAndSelect('product.category', 'category')
            .where('product.clientstore_id = :shopId', { shopId });
        if (body.search) {
            query.andWhere(`(product.name LIKE :search OR CAST(product.number AS CHAR) LIKE :search
                OR product.id IN (SELECT inner_variant.product_id FROM bakery_product_variants inner_variant
                WHERE inner_variant.name LIKE :search OR inner_variant.barcode LIKE :search))`, { search: `%${body.search}%` });
        }
        if (body.category_id) query.andWhere('product.category_id = :categoryId', { categoryId: Number(body.category_id) });
        if (body.status) query.andWhere('product.is_active = :active', { active: body.status === 'Active' });
        return query;
    }

    async listProducts(actor: AuthActor, body: BakeryListDto) {
        const shop = await this.access.shop(actor, body.clientstore_id);
        const query = this.productQuery(shop.id, body).orderBy('product.id', 'DESC');
        const result = await paginateQuery(query, Number(body.page) || 1, Number(body.take) || 10);
        return { ...result, data: result.data.map((product: BakeryProduct) => this.productView(product)) };
    }

    async productKpis(actor: AuthActor, body: BakeryListDto) {
        const shop = await this.access.shop(actor, body.clientstore_id);
        const products = await this.productQuery(shop.id, {}).getMany();
        return {
            totalProducts: products.length,
            activeProducts: products.filter((product) => product.is_active).length,
            inactiveProducts: products.filter((product) => !product.is_active).length,
        };
    }

    async product(actor: AuthActor, id: number) {
        const product = await this.productRepository.findOne({ where: { id }, relations: ['variants', 'category'] });
        if (!product) {
            throw new NotFoundException('Product not found');
        }
        await this.access.shop(actor, product.clientstore_id);
        return this.productView(product);
    }

    private async usedVariantIds(variantIds: number[]) {
        if (!variantIds.length) return new Set<number>();
        const rows = await this.dataSource.query(
            `SELECT DISTINCT variant_id AS id FROM bakery_sale_items WHERE variant_id IN (?)`,
            [variantIds],
        );
        return new Set<number>(rows.map((row: any) => Number(row.id)));
    }

    private cleanUnit(value: any) {
        return Object.values(BakeryUnit).includes(value) ? (value as BakeryUnit) : BakeryUnit.PIECE;
    }

    private cleanNumber(value: any) {
        if (value === null || value === undefined || value === '') {
            return null;
        }
        const number = Number(value);
        if (!Number.isInteger(number) || number < 1) {
            throw new BadRequestException('The number must be a whole number above zero');
        }
        return number;
    }

    private async assertFreeNumber(vendorId: number, value: any, productId?: number) {
        const number = this.cleanNumber(value);
        if (number === null) {
            return null;
        }
        const taken = await this.productRepository.createQueryBuilder('product')
            .leftJoinAndSelect('product.clientstore', 'clientstore')
            .where('product.vendor_id = :vendorId', { vendorId })
            .andWhere('product.number = :number', { number })
            .andWhere(productId ? 'product.id != :productId' : '1 = 1', { productId })
            .getOne();
        if (taken) {
            throw new BadRequestException(`Number ${number} is already used by ${taken.name} in ${taken.clientstore?.store_name}`);
        }
        return number;
    }

    private async validateProduct(shopId: number, vendorId: number, body: BakeryProductDto, productId?: number) {
        const name = String(body.name || '').trim();
        if (!name) throw new BadRequestException('Product name is required');
        if (!(await this.categoryRepository.findOne({ where: { id: body.category_id, clientstore: { id: shopId } } }))) {
            throw new BadRequestException('Choose a category');
        }
        if (!body.variants?.length) throw new BadRequestException('Add at least one size / variant');
        await this.assertFreeNumber(vendorId, body.number, productId);
        return name;
    }

    private variantData(variant: any) {
        const data: any = {
            name: String(variant.name).trim(),
            barcode: String(variant.barcode || '').trim() || null,
            sale_price: roundAmount(Number(variant.sale_price) || 0),
            is_active: variant.is_active !== false,
        };
        data.cost_price = roundAmount(Number(variant.cost_price) || 0);
        return data;
    }

    async createProduct(actor: AuthActor, body: BakeryProductDto) {
        const shop = await this.access.shop(actor, body.clientstore_id);
        const name = await this.validateProduct(shop.id, actor.vendor_id, body);
        const id = await this.dataSource.transaction(async (manager) => {
            const product = await manager.save(BakeryProduct, {
                vendor: { id: actor.vendor_id },
                clientstore: { id: shop.id },
                category: { id: body.category_id },
                number: this.cleanNumber(body.number),
                name,
                unit: this.cleanUnit(body.unit),
                image_url: body.image_url || '',
                is_active: body.is_active !== false,
            });
            await manager.save(BakeryProductVariant, body.variants.map((variant) => ({ ...this.variantData(variant), product: { id: product.id } })));
            return product.id;
        });
        return this.product(actor, id);
    }

    async updateProduct(actor: AuthActor, id: number, body: BakeryProductDto) {
        const existing = await this.product(actor, id);
        const name = await this.validateProduct(existing.clientstore_id, actor.vendor_id, body, existing.id);
        const keepIds = body.variants.map((variant) => Number(variant.id)).filter(Boolean);
        const removed = existing.variants.filter((variant) => !keepIds.includes(variant.id));
        const used = await this.usedVariantIds(removed.map((variant) => variant.id));
        await this.dataSource.transaction(async (manager) => {
            await manager.update(BakeryProduct, existing.id, {
                category: { id: body.category_id },
                number: this.cleanNumber(body.number),
                name,
                unit: this.cleanUnit(body.unit),
                image_url: body.image_url || existing.image_url || '',
                is_active: body.is_active !== false,
            });
            for (const variant of body.variants) {
                const current = existing.variants.find((row) => row.id === Number(variant.id));
                if (current) {
                    await manager.update(BakeryProductVariant, current.id, this.variantData(variant));
                } else {
                    await manager.save(BakeryProductVariant, { ...this.variantData(variant), product: { id: existing.id } });
                }
            }
            const drop = removed.filter((variant) => !used.has(variant.id)).map((variant) => variant.id);
            const hide = removed.filter((variant) => used.has(variant.id)).map((variant) => variant.id);
            if (drop.length) await manager.delete(BakeryProductVariant, { id: In(drop) });
            if (hide.length) await manager.update(BakeryProductVariant, { id: In(hide) }, { is_active: false });
        });
        return this.product(actor, existing.id);
    }

    async history(actor: AuthActor, id: number, variantId: any) {
        const product = await this.product(actor, id);
        const variant = variantId ? product.variants.find((row) => row.id === Number(variantId)) : null;
        if (variantId && !variant) {
            throw new NotFoundException('Size not found on this product');
        }
        const ids = variant ? [variant.id] : product.variants.map((row) => row.id);
        if (!ids.length) {
            return { product, variant: null, rows: [], totals: null };
        }
        const sold = await this.dataSource.query(
            `SELECT item.id, item.variant_id, item.quantity, item.returned_quantity, item.unit_price, item.total, item.cost_price,
                    item.variant_name, sale.id AS sale_id, sale.bill_number, sale.created_at, counter.name AS counter_name, client.full_name AS cashier_name
             FROM bakery_sale_items item
             JOIN bakery_sales sale ON sale.id = item.sale_id
             LEFT JOIN bakery_counters counter ON counter.id = sale.counter_id
             LEFT JOIN clients client ON client.id = sale.cashier_id
             WHERE item.variant_id IN (?) ORDER BY sale.id DESC`,
            [ids],
        );
        const outRows = sold.map((row: any) => {
            const quantity = roundQuantity(parseFloat(row.quantity));
            const returned = roundQuantity(parseFloat(row.returned_quantity) || 0);
            const kept = roundQuantity(quantity - returned);
            const share = quantity ? kept / quantity : 0;
            const amount = roundAmount(parseFloat(row.total) * share);
            const cost = row.cost_price === null ? null : roundAmount(parseFloat(row.cost_price) * kept);
            return {
                kind: 'Out',
                id: `out-${row.id}`,
                variant_id: Number(row.variant_id),
                variant_name: row.variant_name,
                created_at: row.created_at,
                quantity,
                returned_quantity: returned,
                price: roundAmount(parseFloat(row.unit_price)),
                amount,
                cost,
                profit: cost === null ? null : roundAmount(amount - cost),
                sale_id: Number(row.sale_id),
                bill_number: row.bill_number,
                counter: row.counter_name,
                by: row.cashier_name,
            };
        });
        const rows = outRows;
        const piecesOut = roundQuantity(outRows.reduce((sum: number, row: any) => sum + row.quantity - row.returned_quantity, 0));
        const earned = roundAmount(outRows.reduce((sum: number, row: any) => sum + row.amount, 0));
        const costOfSold = roundAmount(outRows.reduce((sum: number, row: any) => sum + (row.cost || 0), 0));
        return {
            product,
            variant: variant ? { id: variant.id, name: variant.name, cost_price: variant.cost_price, sale_price: variant.sale_price } : null,
            rows,
            totals: {
                pieces_sold: piecesOut,
                earned,
                cost_of_sold: costOfSold,
                profit: roundAmount(earned - costOfSold),
            },
        };
    }

    async deleteProduct(actor: AuthActor, id: number) {
        const product = await this.product(actor, id);
        const used = await this.usedVariantIds(product.variants.map((variant) => variant.id));
        if (used.size) {
            await this.productRepository.update(product.id, { is_active: false });
            return { deactivated: true, message: 'This product is on old bills, so it was made inactive instead of deleted.' };
        }
        await this.productRepository.delete(product.id);
        return { message: 'Product deleted' };
    }

    async posCatalog(actor: AuthActor, clientstoreId: any) {
        await this.access.need(actor, 'pos_sell', 'You cannot sell');
        const shop = await this.access.shop(actor, clientstoreId);
        const products = (await this.productRepository.createQueryBuilder('product')
            .innerJoinAndSelect('product.variants', 'variant', 'variant.is_active = 1')
            .leftJoinAndSelect('product.category', 'category')
            .where('product.clientstore_id = :shopId AND product.is_active = 1', { shopId: shop.id })
            .orderBy('product.name', 'ASC')
            .getMany()).map((product) => this.productView(product));
        const categories = (await this.categoryRepository.find({ where: { clientstore: { id: shop.id }, is_active: true }, order: { sort_order: 'ASC', name: 'ASC' } }))
            .map((category) => {
                const inside = products.filter((product) => product.category_id === category.id);
                return { ...category, product_count: inside.length };
            })
            .filter((category) => category.product_count);
        return { categories, products };
    }
}
