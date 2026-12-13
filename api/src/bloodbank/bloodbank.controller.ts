import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { BloodbankService } from './bloodbank.service';
import { AddUnitDto } from './dto/add-unit.dto';
import { CreateBloodRequestDto } from './dto/create-request.dto';
import { SetBloodTypeDto } from './dto/set-blood-type.dto';

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class BloodbankController {
  constructor(private service: BloodbankService) {}

  @Patch('patients/:id/blood-type')
  @Roles(Role.Admin, Role.BloodBank, Role.LabTech)
  setBloodType(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetBloodTypeDto,
  ) {
    return this.service.setPatientBloodType(id, dto.bloodType);
  }

  @Post('blood-units')
  @Roles(Role.Admin, Role.BloodBank)
  addUnit(@Body() dto: AddUnitDto) {
    return this.service.addUnit(dto);
  }

  @Get('blood-units')
  @Roles(Role.Admin, Role.BloodBank)
  findUnits() {
    return this.service.findUnits();
  }

  @Get('blood-inventory')
  @Roles(Role.Admin, Role.BloodBank, Role.Doctor, Role.Nurse)
  inventory() {
    return this.service.findInventory();
  }

  @Patch('blood-units/:id/discard')
  @Roles(Role.Admin, Role.BloodBank)
  discard(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.discard(id);
  }

  @Post('blood-requests')
  @Roles(Role.Admin, Role.Doctor)
  createRequest(@Body() dto: CreateBloodRequestDto) {
    return this.service.createRequest(dto);
  }

  @Get('blood-requests')
  @Roles(Role.Admin, Role.BloodBank, Role.Doctor, Role.Nurse)
  findRequests() {
    return this.service.findRequests();
  }

  @Patch('blood-requests/:id/transfuse')
  @Roles(Role.Admin, Role.BloodBank, Role.Nurse)
  transfuse(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.transfuse(id);
  }

  @Patch('blood-requests/:id/cancel')
  @Roles(Role.Admin, Role.BloodBank, Role.Doctor)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancelRequest(id);
  }
}
