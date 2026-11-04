import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { BakeryNamedService } from 'src/common/bakery-named.service';
import { BakeryAccessService } from 'src/bakery-access/bakery-access.service';
import { BakeryCategory } from './models/bakery-category.entity';

@Injectable()
export class BakeryCategoryService extends BakeryNamedService {
    protected readonly label = 'Category';
    protected readonly alias = 'category';
    protected readonly productColumn = 'category_id';

    constructor(
        access: BakeryAccessService,
        @InjectRepository(BakeryCategory, 'MainConnection') repository: Repository<BakeryCategory>,
        @InjectDataSource('MainConnection') dataSource: DataSource,
    ) {
        super(access, repository, dataSource);
    }

    protected order(query: any) {
        return query.orderBy('category.id', 'DESC');
    }

    protected extraFields(body: any, current?: any) {
        if (body.sort_order === undefined) {
            return current ? {} : { sort_order: 0 };
        }
        return { sort_order: Number(body.sort_order) || 0 };
    }
}
