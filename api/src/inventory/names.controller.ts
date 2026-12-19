import { BadRequestException, Body, Controller, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class NamesDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() nameEn?: string;
}

@Controller('names')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class NamesController {
  constructor(private db: DataSource) {}

  private async setNames(table: 'companies' | 'price_lists', id: string, d: NamesDto) {
    try {
      await this.db.query(
        `UPDATE "${table}" SET "name" = COALESCE($2, "name"),
         "nameEn" = CASE WHEN $3::text IS NULL THEN "nameEn" ELSE NULLIF(trim($3::text), '') END WHERE "id" = $1`,
        [id, d.name?.trim() ?? null, d.nameEn ?? null],
      );
    } catch {
      throw new BadRequestException('الاسم مستخدم قبل كده');
    }
    return { ok: true };
  }

  @Put('company/:id')
  @RequirePermissions(Permission.PricesManage)
  company(@Param('id', ParseUUIDPipe) id: string, @Body() d: NamesDto) {
    return this.setNames('companies', id, d);
  }

  @Put('list/:id')
  @RequirePermissions(Permission.PricesManage)
  list(@Param('id', ParseUUIDPipe) id: string, @Body() d: NamesDto) {
    return this.setNames('price_lists', id, d);
  }
}
