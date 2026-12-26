import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';

export class RefDto {
  @IsString() @MinLength(1) @MaxLength(200) name: string;
  @IsOptional() @IsString() @MaxLength(200) nameEn?: string;
  @IsOptional() @IsString() @MaxLength(30) code?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

const KINDS = ['countries', 'nationalities', 'currencies', 'departments', 'symptoms', 'diagnoses', 'body-parts', 'joints', 'visit-types', 'referrals', 'payment-methods', 'lab-samples', 'lab-units', 'devices', 'fingerprint-devices'];
const check = (kind: string) => {
  if (!KINDS.includes(kind)) throw new BadRequestException('نوع غير معروف');
};

// الصلاحية لكل قايمة بتتراجع من خريطة الشاشات في auth/screens.ts
@Controller('ref-lists')
@UseGuards(AuthGuard('jwt'))
export class RefListsController {
  constructor(private db: DataSource) {}

  @Get(':kind')
  list(@Param('kind') kind: string) {
    check(kind);
    return this.db.query('SELECT "id", "name", "nameEn", "code", "isActive" FROM "ref_lists" WHERE "kind" = $1 ORDER BY "name"', [kind]);
  }

  @Post(':kind')
  async add(@Param('kind') kind: string, @Body() d: RefDto) {
    check(kind);
    if (!d.name.trim()) throw new BadRequestException('اكتب الاسم');
    const rows = await this.db.query(
      'INSERT INTO "ref_lists" ("kind", "name", "nameEn", "code") VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING "id"',
      [kind, d.name.trim(), d.nameEn?.trim() || null, d.code?.trim() || null],
    );
    if (!rows.length) throw new BadRequestException('الاسم موجود قبل كده');
    return { ok: true };
  }

  @Put(':kind/:id')
  async update(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() d: RefDto) {
    check(kind);
    const name = d.name.trim();
    if (!name) throw new BadRequestException('اكتب الاسم');
    const [dup] = await this.db.query('SELECT 1 AS "x" FROM "ref_lists" WHERE "kind" = $1 AND "name" = $2 AND "id" <> $3', [kind, name, id]);
    if (dup) throw new BadRequestException('الاسم موجود قبل كده');
    await this.db.query(
      'UPDATE "ref_lists" SET "name" = $3, "nameEn" = $4, "code" = $5, "isActive" = COALESCE($6, "isActive") WHERE "id" = $1 AND "kind" = $2',
      [id, kind, name, d.nameEn?.trim() || null, d.code?.trim() || null, d.isActive ?? null],
    );
    return { ok: true };
  }
}
