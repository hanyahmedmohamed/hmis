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
import { ChecklistDto } from './dto/checklist.dto';
import { CompleteDto } from './dto/complete.dto';
import { CreateSurgeryDto } from './dto/create-surgery.dto';
import { CreateTheatreDto } from './dto/create-theatre.dto';
import { SurgeryService } from './surgery.service';

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class SurgeryController {
  constructor(private service: SurgeryService) {}

  @Post('theatres')
  @Roles(Role.Admin)
  createTheatre(@Body() dto: CreateTheatreDto) {
    return this.service.createTheatre(dto);
  }

  @Get('theatres')
  @Roles(Role.Admin, Role.Doctor, Role.Nurse, Role.Receptionist)
  findTheatres() {
    return this.service.findTheatres();
  }

  @Post('surgeries')
  @Roles(Role.Admin, Role.Doctor)
  create(@Body() dto: CreateSurgeryDto) {
    return this.service.create(dto);
  }

  @Get('surgeries')
  @Roles(Role.Admin, Role.Doctor, Role.Nurse)
  findAll() {
    return this.service.findAll();
  }

  @Patch('surgeries/:id/checklist')
  @Roles(Role.Admin, Role.Doctor, Role.Nurse)
  checklist(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChecklistDto,
  ) {
    return this.service.setChecklist(id, dto);
  }

  @Patch('surgeries/:id/start')
  @Roles(Role.Admin, Role.Doctor)
  start(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.start(id);
  }

  @Patch('surgeries/:id/complete')
  @Roles(Role.Admin, Role.Doctor)
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteDto,
  ) {
    return this.service.complete(id, dto.notes);
  }

  @Patch('surgeries/:id/cancel')
  @Roles(Role.Admin, Role.Doctor)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(id);
  }
}