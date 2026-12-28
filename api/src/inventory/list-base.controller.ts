import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { effectivePrices } from './list-pricing';
import { listCopay } from '../billing/list-copay';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

export class BaseDto {
  @IsOptional() @IsUUID() baseListId?: string | null;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(-99.99) @Max(1000) basePct: number;
}

export class ListCopayDto {
  @IsIn(['pct', 'amount']) type: 'pct' | 'amount';
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) value: number;
}

@Controller('list-base')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ListBaseController {
  constructor(private db: DataSource) {}

  @Get(':listId/effective')
  @RequirePermissions(Permission.PricesManage)
  async effective(@Param('listId', ParseUUIDPipe) listId: string) {
    return Array.from((await effectivePrices(this.db, listId)).values());
  }

  @Get(':listId/copay')
  @RequirePermissions(Permission.PricesManage)
  copay(@Param('listId', ParseUUIDPipe) listId: string) {
    return listCopay(this.db, listId);
  }

  @Put(':listId/copay/:serviceId')
  @UseGuards(RolesGuard)
  @Roles(Role.Admin)
  async setCopay(@Param('listId', ParseUUIDPipe) listId: string, @Param('serviceId', ParseUUIDPipe) serviceId: string, @Body() d: ListCopayDto) {
    if (d.type === 'pct' && d.value > 100) throw new BadRequestException('النسبة من 0 إلى 100');
    await this.db.query(
      `INSERT INTO "list_copay" ("listId", "serviceId", "type", "value") VALUES ($1, $2, $3, $4)
       ON CONFLICT ("listId", "serviceId") DO UPDATE SET "type" = $3, "value" = $4`,
      [listId, serviceId, d.type, d.value]);
    return { ok: true };
  }

  @Delete(':listId/copay/:serviceId')
  @UseGuards(RolesGuard)
  @Roles(Role.Admin)
  async removeCopay(@Param('listId', ParseUUIDPipe) listId: string, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    await this.db.query('DELETE FROM "list_copay" WHERE "listId" = $1 AND "serviceId" = $2', [listId, serviceId]);
    return { ok: true };
  }

  @Put(':listId')
  @RequirePermissions(Permission.PricesManage)
  async setBase(@Param('listId', ParseUUIDPipe) listId: string, @Body() d: BaseDto) {
    let cur: string | null = d.baseListId ?? null;
    const seen = new Set<string>([listId]);
    while (cur) {
      if (seen.has(cur)) throw new BadRequestException('الربط ده بيعمل دايرة بين القوايم (قايمة بتعتمد على نفسها)');
      seen.add(cur);
      const [r] = await this.db.query('SELECT "baseListId" FROM "price_lists" WHERE "id" = $1', [cur]);
      if (!r) throw new BadRequestException('القايمة المصدر مش موجودة');
      cur = r.baseListId;
    }
    await this.db.query('UPDATE "price_lists" SET "baseListId" = $2, "basePct" = $3 WHERE "id" = $1', [listId, d.baseListId ?? null, d.baseListId ? d.basePct : 0]);
    return { ok: true };
  }
}
