import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Param,
  Post,
} from '@nestjs/common';
import { IssueFreespinsDto } from './dtos/issue-freespins';
import { FreespinsService } from './freespins.service';
import { ApiTags } from '@nestjs/swagger';
import {
  RequireAuthorizer,
  RequirePermission,
} from 'src/submodules/sm-play-common';

@Controller('freespins')
@RequireAuthorizer('USERS')
@ApiTags('Freespins')
export class FreespinsController {
  constructor(private freespinsService: FreespinsService) { }

  @Post('issue')
  @RequirePermission('FREESPIN_ISSUE')
  issueFreespin(
    @Body() payload: IssueFreespinsDto,
    @Headers('x-tenant-id') tenantId: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    return this.freespinsService.issueFreespin(payload, tenantId)
  }

  @Post(':id/cancel')
  @RequirePermission('FREESPIN_CANCEL')
  cancelFreespin(@Param("id") issueId: string) {
    return this.freespinsService.cancelFreespin(issueId)
  }
}
