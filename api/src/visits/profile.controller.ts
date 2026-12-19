import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsString, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

export class ProfileDto {
  @IsString() @MaxLength(1000) allergies: string;
  @IsString() @MaxLength(1000) chronic: string;
  @IsString() @MaxLength(1000) medications: string;
}

@Controller('patient-profile')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ProfileController {
  constructor(private db: DataSource) {}

  @Get(':id')
  @Roles(Role.Admin, Role.Doctor, Role.Nurse)
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const [row] = await this.db.query('SELECT "allergies", "chronic", "medications" FROM "patient_profiles" WHERE "patientId" = $1', [id]);
    return row ?? { allergies: '', chronic: '', medications: '' };
  }

  @Put(':id')
  @Roles(Role.Admin, Role.Doctor, Role.Nurse)
  async save(@Param('id', ParseUUIDPipe) id: string, @Body() d: ProfileDto, @Req() req: { user: { email: string } }) {
    await this.db.query(
      `INSERT INTO "patient_profiles" ("patientId", "allergies", "chronic", "medications", "updatedBy")
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("patientId") DO UPDATE SET "allergies" = $2, "chronic" = $3, "medications" = $4, "updatedBy" = $5, "updatedAt" = now()`,
      [id, d.allergies, d.chronic, d.medications, req.user.email],
    );
    return { ok: true };
  }
}
