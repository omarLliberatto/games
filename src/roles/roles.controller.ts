import {
  Controller,
  Get,
  Post,
  Body,
  Put,
  Param,
  Delete,
} from '@nestjs/common';
import { RolesService } from './roles.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Role } from './model/role.model';
import { Permissions } from 'src/auth/types/permissions.enum';
import { RequirePermissions } from 'src/auth/decorators/require-permission.decorator';
import { GetRoleDto } from './dto/get-role.dto';

@ApiTags('Roles')
@Controller('roles')
@ApiBearerAuth('access-token')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post()
  @ApiResponse({ status: 201, type: Role })
  @RequirePermissions(Permissions.CREATE_ROLE)
  create(@Body() createRoleDto: CreateRoleDto) {
    return this.rolesService.create(createRoleDto);
  }

  @Get()
  @ApiOkResponse({ type: [GetRoleDto] })
  @RequirePermissions(Permissions.GET_ROLES)
  findAll() {
    return this.rolesService.findAll();
  }

  @Get(':id')
  @ApiOkResponse({ type: GetRoleDto })
  @RequirePermissions(Permissions.GET_ROLES)
  findOne(@Param('id') id: string) {
    return this.rolesService.findOne(id);
  }

  @Put(':id')
  @ApiOkResponse({ type: Role })
  @RequirePermissions(Permissions.UPDATE_ROLE)
  update(@Param('id') id: string, @Body() updateRoleDto: UpdateRoleDto) {
    return this.rolesService.update(id, updateRoleDto);
  }

  @Delete(':id')
  @RequirePermissions(Permissions.DELETE_ROLE)
  remove(@Param('id') id: string) {
    return this.rolesService.remove(id);
  }
}
