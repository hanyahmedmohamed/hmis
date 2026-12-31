import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards, Delete, ParseIntPipe } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsUUID } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { MoneyDto } from './dto/money.dto';
import { AdmitDto } from './dto/admit.dto';
import { TransferDto } from './dto/transfer.dto';
import { WardsService } from './wards.service';
import { SurgeryAdmissionDto } from './dto/surgery-admission.dto';

export class SecondDoctorDto {
  @IsOptional() @IsUUID() doctorId?: string | null;
}

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class WardsController {
  constructor(private service: WardsService) {}

  // ---- الدخول والتحويل والخروج ----
  @Get('stay/quote')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  quote(
    @Query('bedId', ParseUUIDPipe) bedId: string,
    @Query('companyId', new ParseUUIDPipe({ optional: true })) companyId?: string,
    @Query('listId', new ParseUUIDPipe({ optional: true })) listId?: string,
  ) {
    return this.service.quote(bedId, companyId ?? null, listId ?? null);
  }

  @Post('surgery-admissions')
  @Roles(Role.Admin, Role.Receptionist)
  admitForSurgery(@Body() dto: SurgeryAdmissionDto) {
    return this.service.admitForSurgery(dto);
  }

  @Get('surgery-admissions/theatres')
  @Roles(Role.Admin, Role.Receptionist)
  theatres() {
    return this.service.theatres();
  }

  @Get('admissions/:id/shares')
  @Roles(Role.Admin, Role.Receptionist)
  shares(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.shares(id);
  }

  @Get('admissions/:id/summary')
  @Roles(Role.Admin, Role.Receptionist)
  summary(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.summary(id);
  }

  @Post('admissions/:id/second-doctor')
  @Roles(Role.Admin, Role.Receptionist)
  secondDoctor(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SecondDoctorDto) {
    return this.service.setSecondDoctor(id, dto.doctorId ?? null);
  }

  @Post('admissions')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  admit(@Body() dto: AdmitDto) {
    return this.service.admit(dto);
  }

  @Get('admissions')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  findAdmissions(@Query('open') open?: string) {
    return this.service.findAdmissions(open === 'true');
  }

  @Get('admissions/:id/charges')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  charges(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.charges(id);
  }

  @Get('admissions/:id/statement')
  @Roles(Role.Admin, Role.Receptionist)
  printData(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: { email: string } }) {
    return this.service.printData(id, req.user.email);
  }

  @Post('admissions/:id/operations/:serviceId')
  @Roles(Role.Admin, Role.Receptionist)
  addOperation(@Param('id', ParseUUIDPipe) id: string, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    return this.service.addOperation(id, serviceId);
  }

  @Delete('admissions/:id/operations/:index')
  @Roles(Role.Admin)
  removeOperation(@Param('id', ParseUUIDPipe) id: string, @Param('index', ParseIntPipe) index: number) {
    return this.service.removeOperation(id, index);
  }

  @Post('admissions/:id/transfer')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferDto,
  ) {
    return this.service.transfer(id, dto.bedId);
  }

  @Get('admissions/:id/deposits')
  @Roles(Role.Admin, Role.Receptionist)
  deposits(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.deposits(id);
  }

  @Post('admissions/:id/deposits')
  @Roles(Role.Admin, Role.Receptionist)
  deposit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyDto, @Req() req: { user: { email: string } }) {
    return this.service.receipt(id, 'deposit', dto.amount, req.user.email);
  }

  @Post('admissions/:id/refunds')
  @Roles(Role.Admin, Role.Receptionist)
  refund(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyDto, @Req() req: { user: { email: string } }) {
    return this.service.receipt(id, 'refund', dto.amount, req.user.email);
  }

  @Post('admissions/:id/discharge')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor)
  discharge(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.discharge(id);
  }
}