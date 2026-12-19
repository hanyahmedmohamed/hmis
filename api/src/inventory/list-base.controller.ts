import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { effectivePrices } from './list-pricing';

export class BaseDto {
  @IsOptional() @IsUUID() baseListId?: string | null;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(-99.99) @Max(1000) basePct: number;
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
