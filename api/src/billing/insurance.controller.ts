import { Body, ConflictException, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsString, IsUUID, Max, Min, MinLength, ValidateIf } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

export class InsurerDto {
  @IsString() @MinLength(2)
  name: string;

  @IsInt() @Min(0) @Max(100)
  coverage: number;
}

export class LinkDto {
  @ValidateIf((o: LinkDto) => o.insurerId !== null) @IsUUID()
  insurerId: string | null;
}

@Controller('insurers')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class InsuranceController {
  constructor(private db: DataSource) {}

  @Get()
  @Roles(Role.Admin, Role.Receptionist)
  list() {
    return this.db.query('SELECT * FROM "insurers" ORDER BY "name"');
  }

  @Get('patients')
  @Roles(Role.Admin, Role.Receptionist)
  links() {
    return this.db.query('SELECT "id" AS "patientId", "insurerId" FROM "patients" WHERE "insurerId" IS NOT NULL');
  }

  @Post()
  @Roles(Role.Admin)
  async create(@Body() dto: InsurerDto) {
    const rows = await this.db.query(
      'INSERT INTO "insurers" ("name", "coverage") VALUES ($1, $2) ON CONFLICT ("name") DO NOTHING RETURNING *',
      [dto.name, dto.coverage],
    );
    if (!rows.length) throw new ConflictException('الشركة متسجلة قبل كده');
    return rows[0];
  }

  @Put('patient/:id')
  @Roles(Role.Admin, Role.Receptionist)
  async link(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkDto) {
    await this.db.query('UPDATE "patients" SET "insurerId" = $1 WHERE "id" = $2', [dto.insurerId, id]);
    return { ok: true };
  }
}
