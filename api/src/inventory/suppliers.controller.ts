import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class SupplierDto {
  @IsString() @MinLength(2, { message: 'الاسم الإنجليزي مطلوب' }) nameEn: string;
  @IsString() @MinLength(2, { message: 'الاسم العربي مطلوب' }) name: string;
  @IsBoolean() isActive: boolean;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() commercialReg?: string;
  @IsOptional() @IsString() taxReg?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() fax?: string;
  @IsOptional() @IsString() website?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() contactPhone?: string;
  @IsOptional() @IsString() contactEmail?: string;
  @IsOptional() @IsString() notes?: string;
}
const COLS = ['nameEn', 'name', 'isActive', 'description', 'commercialReg', 'taxReg', 'address', 'phone', 'fax', 'website', 'contactName', 'contactPhone', 'contactEmail', 'notes'] as const;
const values = (d: SupplierDto) => COLS.map((c) => (typeof d[c] === 'string' ? (d[c] as string).trim() || null : (d[c] ?? null)));
const saveError = (e: unknown) => ((e as { code?: string }).code === '23505' ? new BadRequestException('اسم المورد موجود قبل كده') : e);

@Controller('suppliers')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class SuppliersController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.InventoryManage)
  list() {
    return this.db.query('SELECT * FROM "inv_suppliers" ORDER BY "name"');
  }

  @Post()
  @RequirePermissions(Permission.InventoryManage)
  async create(@Body() d: SupplierDto) {
    try {
      const [row] = await this.db.query(
        `INSERT INTO "inv_suppliers" (${COLS.map((c) => `"${c}"`).join(', ')}) VALUES (${COLS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING "id"`,
        values(d),
      );
      return row;
    } catch (e) {
      throw saveError(e);
    }
  }

  @Put(':id')
  @RequirePermissions(Permission.InventoryManage)
  async edit(@Param('id', ParseUUIDPipe) id: string, @Body() d: SupplierDto) {
    try {
      await this.db.query(`UPDATE "inv_suppliers" SET ${COLS.map((c, i) => `"${c}" = $${i + 2}`).join(', ')} WHERE "id" = $1`, [id, ...values(d)]);
    } catch (e) {
      throw saveError(e);
    }
    return { ok: true };
  }
}
