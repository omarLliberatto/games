import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import {
  CurrentPlayer,
  getTenantIdFromRequest,
  Public,
  RequireAuthorizer,
  RequirePermissions,
} from 'src/submodules/sm-play-common';
import { RequestPlayerData } from 'src/submodules/sm-play-common/types/request-data';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';

import { AssignFreespinCampaignDto } from './dtos/assign-freespin-campaign.dto';
import { CreateFreespinCampaignDto } from './dtos/create-freespin-campaign.dto';
import { IssueFreespinsDto } from './dtos/issue-freespins';
import { InternalAssignFreespinCampaignDto } from './dtos/internal-assign-freespin-campaign.dto';
import { ListFreespinsDto } from './dtos/list-freespins.dto';
import { UpdateFreespinCampaignDto } from './dtos/update-freespin-campaign.dto';
import { UpdateFreespinCampaignStatusDto } from './dtos/update-freespin-campaign-status.dto';
import { FreespinsService } from './freespins.service';

@Controller('freespins')
@RequireAuthorizer('USERS')
@ApiTags('Freespins')
export class FreespinsController {
  constructor(private freespinsService: FreespinsService) {}

  @Post('issue')
  @RequirePermissions('FREESPIN_ISSUE')
  issueFreespin(
    @Body() payload: IssueFreespinsDto,
    @Headers('x-tenant-id') tenantId: string,
  ) {
    return this.freespinsService.issueFreespin(payload, this.assertTenantId(tenantId));
  }

  @Get('campaigns')
  @RequirePermissions('FREESPIN_ISSUE')
  listCampaigns(@Headers('x-tenant-id') tenantId: string) {
    return this.freespinsService.listCampaigns(this.assertTenantId(tenantId));
  }

  @Post('campaigns')
  @RequirePermissions('FREESPIN_ISSUE')
  createCampaign(@Body() payload: CreateFreespinCampaignDto) {
    return this.freespinsService.createCampaign(payload, payload.tenantId);
  }

  @Get('campaigns/:id')
  @RequirePermissions('FREESPIN_ISSUE')
  getCampaign(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string,
  ) {
    return this.freespinsService.getCampaign(id, this.assertTenantId(tenantId));
  }

  @Patch('campaigns/:id')
  @RequirePermissions('FREESPIN_ISSUE')
  updateCampaign(
    @Param('id') id: string,
    @Body() payload: UpdateFreespinCampaignDto,
  ) {
    const tenantId = payload.tenantId ?? '';
    if (!tenantId) throw new BadRequestException('tenantId is required in body');
    return this.freespinsService.updateCampaign(id, tenantId, payload);
  }

  @Patch('campaigns/:id/status')
  @RequirePermissions('FREESPIN_ISSUE')
  updateCampaignStatus(
    @Param('id') id: string,
    @Body() payload: UpdateFreespinCampaignStatusDto & { tenantId?: string },
    @Headers('x-tenant-id') tenantId: string,
  ) {
    const tid = payload.tenantId ?? this.assertTenantId(tenantId);
    return this.freespinsService.updateCampaignActive(id, tid, payload.isActive);
  }

  @Post('campaigns/:id/assign')
  @RequirePermissions('FREESPIN_ISSUE')
  assignCampaign(
    @Param('id') id: string,
    @Body() payload: AssignFreespinCampaignDto & { tenantId?: string },
    @Headers('x-tenant-id') tenantId: string,
  ) {
    const tid = payload.tenantId ?? this.assertTenantId(tenantId);
    return this.freespinsService.assignCampaign(id, tid, payload);
  }

  @Get('assignments')
  @RequirePermissions('FREESPIN_ISSUE')
  listAssignments(
    @Query() query: ListFreespinsDto,
    @Headers('x-tenant-id') tenantId: string,
  ) {
    return this.freespinsService.listAssignments(this.assertTenantId(tenantId), query);
  }

  @Post(':id/cancel')
  @RequirePermissions('FREESPIN_CANCEL')
  cancelFreespin(@Param('id') issueId: string) {
    return this.freespinsService.cancelFreespin(issueId);
  }

  @Post('internal/campaigns/:id/assign-player')
  @Public()
  @UseGuards(ApiKeyGuard)
  assignCampaignToPlayerInternal(
    @Param('id') id: string,
    @Body() payload: InternalAssignFreespinCampaignDto,
  ) {
    return this.freespinsService.assignCampaignToPlayerInternal(id, payload);
  }

  @Get('player/me')
  @RequireAuthorizer('PLAYERS')
  getMyFreespins(
    @Req() request: Request,
    @CurrentPlayer() player: RequestPlayerData,
    @Query() query: ListFreespinsDto,
  ) {
    const tenantId = this.getPlayerTenantId(request, player);
    return this.freespinsService.getPlayerFreespins(
      player.id,
      tenantId,
      query.status,
    );
  }

  @Post('player/me/:id/activate')
  @RequireAuthorizer('PLAYERS')
  activateMyFreespin(
    @Req() request: Request,
    @CurrentPlayer() player: RequestPlayerData,
    @Param('id') assignmentId: string,
  ) {
    const tenantId = this.getPlayerTenantId(request, player);
    return this.freespinsService.activatePlayerFreespin(
      assignmentId,
      player.id,
      tenantId,
    );
  }

  // Takes the first UUID value — AWS API Gateway can join multiple header values with ","
  private assertTenantId(tenantId?: string): string {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }
    return tenantId.split(',')[0].trim();
  }

  private getPlayerTenantId(request: Request, player?: RequestPlayerData) {
    const tenantId = getTenantIdFromRequest(request) || player?.tenant_id;
    if (!tenantId) {
      throw new BadRequestException('tenantId is required');
    }
    if (!player?.id) {
      throw new BadRequestException('player is required');
    }
    return tenantId;
  }
}
