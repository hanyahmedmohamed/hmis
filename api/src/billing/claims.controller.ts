import { Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

@Controller('claims')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ClaimsController {
  constructor(private db: DataSource) {}

  @Get()
  @Roles(Role.Admin, Role.Receptionist)
  list() {
    return this.db.query(`
      SELECT i."id", i."number", i."insurerName", i."insurerShare", p."fullName",
             to_char(i."insurerCollectedAt", 'YYYY-MM-DD') AS "collectedAt"
      FROM "invoices" i JOIN "patients" p ON p."id" = i."patientId"
      WHERE i."insurerShare" > 0 AND i."status" <> 'void'
      ORDER BY i."insurerCollectedAt" DESC NULLS FIRST, i."createdAt" DESC`);
  }

  @Patch(':id')
  @Roles(Role.Admin)
  async toggle(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query(
      'UPDATE "invoices" SET "insurerCollectedAt" = CASE WHEN "insurerCollectedAt" IS NULL THEN CURRENT_DATE END WHERE "id" = $1 AND "insurerShare" > 0',
      [id],
    );
    return { ok: true };
  }
}
