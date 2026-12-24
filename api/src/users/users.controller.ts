import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SetPermissionsDto } from './dto/set-permissions.dto';
import { Role } from './role.enum';
import { UsersService } from './users.service';
import { Permission } from './permission.enum';
import { SCREEN_PERMISSIONS } from '../auth/screens';

@Controller('users')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class UsersController {
  constructor(private service: UsersService) {}

  @Get()
  @Roles(Role.Admin)
  list() {
    return this.service.list();
  }

    @Get('permissions')
  @Roles(Role.Admin)
  allPermissions() {
    return [...SCREEN_PERMISSIONS, ...Object.values(Permission)];
  }

  @Patch(':id/permissions')
  @Roles(Role.Admin)
  setPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPermissionsDto,
  ) {
    return this.service.setPermissions(id, dto.permissions);
  }
}