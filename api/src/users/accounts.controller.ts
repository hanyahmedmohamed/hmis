import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AccountsService } from './accounts.service';
import { AccountDto, GroupDto } from './dto/account.dto';
import { Role } from './role.enum';

type AuthReq = { user: { id: string } };

@Controller('user-accounts')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.Admin)
export class AccountsController {
  constructor(private service: AccountsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get('employees')
  employees() {
    return this.service.employees();
  }

  @Get('groups')
  groups() {
    return this.service.groups();
  }

  @Post('groups')
  addGroup(@Body() dto: GroupDto, @Req() req: AuthReq) {
    return this.service.saveGroup(null, dto, req.user.id);
  }

  @Put('groups/:id')
  editGroup(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GroupDto, @Req() req: AuthReq) {
    return this.service.saveGroup(id, dto, req.user.id);
  }

  @Post()
  add(@Body() dto: AccountDto, @Req() req: AuthReq) {
    return this.service.save(null, dto, req.user.id);
  }

  @Put(':id')
  edit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AccountDto, @Req() req: AuthReq) {
    return this.service.save(id, dto, req.user.id);
  }
}
