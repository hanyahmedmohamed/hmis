import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { AdmitDto } from './dto/admit.dto';
import { CreateBedDto } from './dto/create-bed.dto';
import { CreateWardDto } from './dto/create-ward.dto';
import { TransferDto } from './dto/transfer.dto';
import { WardsService } from './wards.service';

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class WardsController {
  constructor(private service: WardsService) {}

  // ---- العنابر والأسرّة ----
  @Post('wards')
  @Roles(Role.Admin)
  createWard(@Body() dto: CreateWardDto) {
    return this.service.createWard(dto);
  }

  @Get('wards')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  findWards() {
    return this.service.findWards();
  }

  @Post('beds')
  @Roles(Role.Admin)
  createBed(@Body() dto: CreateBedDto) {
    return this.service.createBed(dto);
  }

  @Get('beds')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  findBeds() {
    return this.service.findBeds();
  }

  @Get('bed-rates')
  @Roles(Role.Admin, Role.Receptionist)
  findRates() {
    return this.service.findRates();
  }

  // ---- الدخول والتحويل والخروج ----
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

  @Post('admissions/:id/transfer')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferDto,
  ) {
    return this.service.transfer(id, dto.bedId);
  }

  @Post('admissions/:id/discharge')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor)
  discharge(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.discharge(id);
  }
}