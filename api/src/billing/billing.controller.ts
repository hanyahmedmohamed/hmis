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
import { BillingService } from './billing.service';
import { AddPaymentDto } from './dto/add-payment.dto';
import { CreateInvoiceDto } from './dto/create-invoice.dto';

@Controller('invoices')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class BillingController {
  constructor(private billingService: BillingService) {}

  @Post()
  @Roles(Role.Admin, Role.Receptionist)
  create(@Body() dto: CreateInvoiceDto) {
    return this.billingService.create(dto);
  }

  @Get()
  @Roles(Role.Admin, Role.Receptionist)
  findAll(@Query('patientId') patientId?: string) {
    return this.billingService.findAll(patientId);
  }

  @Get(':id')
  @Roles(Role.Admin, Role.Receptionist)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingService.findOne(id);
  }

  @Post(':id/payments')
  @Roles(Role.Admin, Role.Receptionist)
  addPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddPaymentDto,
  ) {
    return this.billingService.addPayment(id, dto);
  }
}