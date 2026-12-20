import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { AddBatchDto } from './dto/add-batch.dto';
import { CreateDrugDto } from './dto/create-drug.dto';
import { CreatePrescriptionDto } from './dto/create-prescription.dto';
import { PharmacyService } from './pharmacy.service';

type U = { user: { email: string } };

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class PharmacyController {
  constructor(private service: PharmacyService) {}

  @Post('drugs')
  @Roles(Role.Admin, Role.Pharmacist)
  createDrug(@Body() dto: CreateDrugDto) {
    return this.service.createDrug(dto);
  }

  @Post('drug-batches')
  @Roles(Role.Admin, Role.Pharmacist)
  addBatch(@Body() dto: AddBatchDto, @Req() req: U) {
    return this.service.addBatch(dto, req.user.email);
  }

  @Get('drugs/stock')
  @Roles(Role.Admin, Role.Pharmacist, Role.Doctor, Role.Nurse)
  findStock() {
    return this.service.findStock();
  }

  @Get('drugs/alerts')
  @Roles(Role.Admin, Role.Pharmacist)
  findAlerts() {
    return this.service.findAlerts();
  }

  @Post('prescriptions')
  @Roles(Role.Admin, Role.Doctor)
  createPrescription(@Body() dto: CreatePrescriptionDto) {
    return this.service.createPrescription(dto);
  }

  @Get('prescriptions')
  @Roles(Role.Admin, Role.Pharmacist, Role.Doctor, Role.Nurse)
  findPrescriptions(@Query('status') status?: string) {
    return this.service.findPrescriptions(status);
  }

  @Patch('prescriptions/:id/dispense')
  @Roles(Role.Admin, Role.Pharmacist)
  dispense(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.service.dispense(id, req.user.email);
  }

  @Patch('prescriptions/:id/cancel')
  @Roles(Role.Admin, Role.Doctor, Role.Pharmacist)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancelPrescription(id);
  }
}