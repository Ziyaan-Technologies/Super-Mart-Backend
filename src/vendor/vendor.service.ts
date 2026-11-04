import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { AbstractService } from 'src/common/abstract.service';
import { Client, ClientType } from 'src/client/models/client.entity';
import { Role, RoleType } from 'src/role/role.entity';
import { BusinessType, Vendor } from './models/vendor.entity';
import { VendorCreateDto } from './models/vendor.dto';

@Injectable()
export class VendorService extends AbstractService {
    constructor(
        @InjectRepository(Vendor, 'MainConnection') private readonly vendorRepository: Repository<Vendor>,
        @InjectDataSource('MainConnection') private readonly dataSource: DataSource,
    ) {
        super(vendorRepository);
    }

    roleTypeFor(type: BusinessType) {
        return type === BusinessType.ELECTRIC ? RoleType.ELECTRIC : type === BusinessType.BAKERY ? RoleType.BAKERY : RoleType.VENDOR;
    }

    assertBusinessTypeChange(current: BusinessType, next?: BusinessType) {
        if (next && this.roleTypeFor(current) !== this.roleTypeFor(next)) {
            throw new BadRequestException('A client cannot be switched to or from Electric Store or Bakery after it is created');
        }
    }

    async createWithOwner(body: VendorCreateDto): Promise<Vendor> {
        const { owner, country_id, city_id, ...data } = body;
        const roleType = this.roleTypeFor(data.business_type);
        return this.dataSource.transaction(async (manager) => {
            const ownerRole = await manager.findOne(Role, { where: { name: 'Owner', type: roleType, is_system: true, vendor: IsNull() } });
            if (!ownerRole) {
                throw new BadRequestException('Owner role is missing. Run the seed script first.');
            }
            const existingClient = await manager.findOne(Client, { where: [{ email: owner.email }, { phone: owner.phone }], withDeleted: true });
            if (existingClient) {
                throw new BadRequestException('Owner email or phone is already used by another account');
            }
            const vendor = await manager.save(Vendor, {
                ...data,
                owner_name: data.owner_name || owner.full_name,
                country: { id: country_id },
                city: city_id ? { id: city_id } : null,
            });
            await manager.save(Client, {
                client_type: ClientType.OWNER,
                full_name: owner.full_name,
                email: owner.email,
                phone: owner.phone,
                password: await bcrypt.hash(owner.password, 12),
                is_active: true,
                vendor: { id: vendor.id },
                role: { id: ownerRole.id },
                country: { id: country_id },
                city: city_id ? { id: city_id } : null,
            });
            // every client gets its own copies of the staff roles, so one client's
            // permissions can be changed without touching anybody else's
            const templates = await manager.find(Role, { where: { type: roleType, is_system: true, vendor: IsNull() }, relations: ['permissions'] });
            await manager.save(Role, templates.filter((role) => role.name !== 'Owner').map((role) => manager.create(Role, {
                name: role.name,
                type: roleType,
                is_system: false,
                vendor: { id: vendor.id },
                permissions: role.permissions,
            })));
            return vendor;
        });
    }
}
