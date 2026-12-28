import { Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

@Controller('clinic-services')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ClinicServicesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  async all() {
    return this.db.query(`SELECT cs."id", cs."isActive", c."name" AS "clinic", t."name" AS "type", s."name" AS "service", lp."price"
        FROM "clinic_services" cs JOIN "clinics" c ON c."id" = cs."clinicId" JOIN "visit_types" t ON t."id" = cs."visitTypeId"
        JOIN "price_list" s ON s."id" = cs."serviceId"
        LEFT JOIN "list_prices" lp ON lp."serviceId" = s."id" AND lp."listId" = (SELECT "id" FROM "price_lists" WHERE "isDefault" LIMIT 1)
        ORDER BY c."name", t."name"`);
  }

  @Patch(':id')
  @RequirePermissions(Permission.PricesManage)
  async toggle(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('UPDATE "clinic_services" SET "isActive" = NOT "isActive" WHERE "id" = $1', [id]);
    return { ok: true };
  }
}
