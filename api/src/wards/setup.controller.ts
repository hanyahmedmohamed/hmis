import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { CreateBedDto } from './dto/create-bed.dto';
import { CreateFloorDto, CreateRoomDto, CreateTypeDto, OperationDto, RoomTypeDto, TypeServiceLinkDto, TypeServicesDto } from './dto/setup.dto';

// الأدوار والغرف والأسرّة وأنواع الإقامة
@Controller('stay')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class SetupController {
  constructor(private db: DataSource) {}

  @Get('setup')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async setup() {
    const [floors, rooms, beds, types, typeServices, services, companies, lists, operations, operationServices] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "floors" ORDER BY "name"'),
      this.db.query('SELECT "id", "name", "floorId", "typeId" FROM "rooms" ORDER BY "name"'),
      this.db.query('SELECT "id", "number", "roomId", "status" FROM "beds" WHERE "roomId" IS NOT NULL ORDER BY "number"'),
      this.db.query(`SELECT t."id", t."name", t."serviceId", lp."price" FROM "accommodation_types" t
        LEFT JOIN "list_prices" lp ON lp."serviceId" = t."serviceId" AND lp."listId" = (SELECT "id" FROM "price_lists" WHERE "isDefault") ORDER BY t."name"`),
      this.db.query('SELECT a."typeId", a."serviceId", a."qty", s."name" FROM "accommodation_services" a JOIN "price_list" s ON s."id" = a."serviceId" ORDER BY s."name"'),
      this.db.query('SELECT "id", "name", "category" FROM "price_list" ORDER BY "category", "name"'),
      this.db.query('SELECT "id", "name" FROM "companies" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "price_lists" ORDER BY "isDefault" DESC, "name"'),
      this.db.query('SELECT o.*, s."name" FROM "operation_packages" o JOIN "price_list" s ON s."id" = o."serviceId" ORDER BY s."name"'),
      this.db.query('SELECT o."operationId", o."serviceId", o."qty", s."name" FROM "operation_services" o JOIN "price_list" s ON s."id" = o."serviceId" ORDER BY s."name"'),
    ]);
    return { floors, rooms, beds, types, typeServices, services, companies, lists, operations, operationServices };
  }

  @Post('floors')
  @Roles(Role.Admin)
  addFloor(@Body() d: CreateFloorDto) {
    return this.insert('INSERT INTO "floors" ("name") VALUES ($1) RETURNING "id"', [d.name.trim()], 'اسم الدور مستخدم');
  }

  @Post('rooms')
  @Roles(Role.Admin)
  addRoom(@Body() d: CreateRoomDto) {
    return this.insert('INSERT INTO "rooms" ("floorId", "name", "typeId") VALUES ($1, $2, $3) RETURNING "id"', [d.floorId, d.name.trim(), d.typeId], 'الغرفة موجودة في الدور ده');
  }

  // تغيير نوع الغرفة بيأثر على الدخول والتحويل الجديد بس
  @Put('rooms/:id')
  @Roles(Role.Admin)
  async setRoomType(@Param('id', ParseUUIDPipe) id: string, @Body() d: RoomTypeDto) {
    await this.db.query('UPDATE "rooms" SET "typeId" = $2 WHERE "id" = $1', [id, d.typeId]);
    return { ok: true };
  }

  @Post('beds')
  @Roles(Role.Admin)
  addBed(@Body() d: CreateBedDto) {
    return this.insert('INSERT INTO "beds" ("roomId", "number") VALUES ($1, $2) RETURNING "id"', [d.roomId, d.number.trim()], 'رقم السرير موجود في الغرفة دي');
  }

  // نوع الإقامة بيتربط بخدمة موجودة في دليل الخدمات، وسعره بييجي من قوايم الأسعار
  @Post('types')
  @Roles(Role.Admin)
  async addType(@Body() d: CreateTypeDto) {
    const [s] = await this.db.query('SELECT "name" FROM "price_list" WHERE "id" = $1', [d.serviceId]);
    if (!s) throw new BadRequestException('الخدمة غير موجودة');
    return this.insert('INSERT INTO "accommodation_types" ("name", "serviceId") VALUES ($1, $2) RETURNING "id"', [d.name?.trim() || s.name, d.serviceId], 'نوع الإقامة موجود قبل كده');
  }

  @Put('types/:id/service')
  @Roles(Role.Admin)
  async setTypeService(@Param('id', ParseUUIDPipe) id: string, @Body() d: TypeServiceLinkDto) {
    await this.db.query('DELETE FROM "accommodation_services" WHERE "typeId" = $1 AND "serviceId" = $2', [id, d.serviceId]);
    await this.db.query('UPDATE "accommodation_types" SET "serviceId" = $2 WHERE "id" = $1', [id, d.serviceId]);
    return { ok: true };
  }

  @Put('types/:id/services')
  @Roles(Role.Admin)
  async setServices(@Param('id', ParseUUIDPipe) id: string, @Body() d: TypeServicesDto) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query('SELECT "serviceId" FROM "accommodation_types" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!t) throw new BadRequestException('نوع الإقامة غير موجود');
      if (d.services.some((s) => s.serviceId === t.serviceId)) throw new BadRequestException('خدمة الإقامة نفسها بتتحسب لوحدها');
      await m.query('DELETE FROM "accommodation_services" WHERE "typeId" = $1', [id]);
      for (const s of d.services) {
        await m.query('INSERT INTO "accommodation_services" ("typeId", "serviceId", "qty") VALUES ($1, $2, $3)', [id, s.serviceId, s.qty]);
      }
    });
    return { ok: true };
  }

  @Put('operations/:serviceId')
  @Roles(Role.Admin)
  async setOperation(@Param('serviceId', ParseUUIDPipe) id: string, @Body() d: OperationDto) {
    await this.db.query(
      `INSERT INTO "operation_packages" VALUES ($1, $2, $3, $4)
       ON CONFLICT ("serviceId") DO UPDATE SET "stayDays" = $2, "suppliesLimit" = $3, "drugsLimit" = $4`,
      [id, d.stayDays, d.suppliesLimit, d.drugsLimit],
    );
    return { ok: true };
  }

  @Put('operations/:serviceId/services')
  @Roles(Role.Admin)
  async setOperationServices(@Param('serviceId', ParseUUIDPipe) id: string, @Body() d: TypeServicesDto) {
    await this.db.transaction(async (m) => {
      await m.query('DELETE FROM "operation_services" WHERE "operationId" = $1', [id]);
      for (const s of d.services) {
        await m.query('INSERT INTO "operation_services" VALUES ($1, $2, $3)', [id, s.serviceId, s.qty]);
      }
    });
    return { ok: true };
  }

  @Delete('operations/:serviceId')
  @Roles(Role.Admin)
  async removeOperation(@Param('serviceId', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "operation_packages" WHERE "serviceId" = $1', [id]);
    return { ok: true };
  }

  @Delete('floors/:id')
  @Roles(Role.Admin)
  removeFloor(@Param('id', ParseUUIDPipe) id: string) {
    return this.remove('floors', id, 'الدور فيه غرف');
  }

  @Delete('rooms/:id')
  @Roles(Role.Admin)
  removeRoom(@Param('id', ParseUUIDPipe) id: string) {
    return this.remove('rooms', id, 'الغرفة فيها أسرّة');
  }

  @Delete('beds/:id')
  @Roles(Role.Admin)
  removeBed(@Param('id', ParseUUIDPipe) id: string) {
    return this.remove('beds', id, 'السرير ليه سجل دخول، مينفعش يتحذف');
  }

  @Delete('types/:id')
  @Roles(Role.Admin)
  removeType(@Param('id', ParseUUIDPipe) id: string) {
    return this.remove('accommodation_types', id, 'النوع مربوط بغرف');
  }

  private async insert(sql: string, params: unknown[], message: string) {
    try {
      return (await this.db.query(sql, params))[0];
    } catch {
      throw new ConflictException(message);
    }
  }

  private async remove(table: string, id: string, message: string) {
    try {
      await this.db.query(`DELETE FROM "${table}" WHERE "id" = $1`, [id]);
    } catch {
      throw new ConflictException(message);
    }
    return { ok: true };
  }
}
