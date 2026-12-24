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
import { CreateLabOrderDto } from './dto/create-lab-order.dto';
import { CreateTestDto } from './dto/create-test.dto';
import { EnterResultDto } from './dto/enter-result.dto';
import { LabService } from './lab.service';

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class LabController {
  constructor(private service: LabService) {}

  @Post('lab-tests')
  @Roles(Role.Admin, Role.LabTech)
  createTest(@Body() dto: CreateTestDto) {
    return this.service.createTest(dto);
  }

  @Get('lab-tests')
  @Roles(Role.Admin, Role.LabTech, Role.Doctor)
  findTests() {
    return this.service.findTests();
  }

  @Post('lab-orders')
  @Roles(Role.Admin, Role.Doctor)
  createOrder(@Body() dto: CreateLabOrderDto, @Req() req: { user: { email: string } }) {
    return this.service.createOrder(dto, req.user.email);
  }

  @Get('lab-orders')
  @Roles(Role.Admin, Role.LabTech, Role.Doctor, Role.Nurse)
  findOrders(@Query('status') status?: string) {
    return this.service.findOrders(status);
  }

  @Patch('lab-order-items/:id/result')
  @Roles(Role.Admin, Role.LabTech)
  enterResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnterResultDto,
    @Req() req: { user: { email: string } },
  ) {
    return this.service.enterResult(id, dto.value, req.user.email);
  }

  @Patch('lab-orders/:id/cancel')
  @Roles(Role.Admin, Role.Doctor)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancelOrder(id);
  }
}