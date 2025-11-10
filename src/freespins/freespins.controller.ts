import { Body, Controller, Post } from '@nestjs/common';
import { IssueFreespinsDto } from './dtos/issue-freespins';
import { FreespinsService } from './freespins.service';
import { ApiTags } from '@nestjs/swagger';

@Controller('freespins')
@ApiTags('Freespins')
export class FreespinsController {
  constructor(private freespinsService: FreespinsService) { }

  @Post('issue')
  issueFreespin(@Body() payload: IssueFreespinsDto) {
    return this.freespinsService.issueFreespin(payload)
  }
}
