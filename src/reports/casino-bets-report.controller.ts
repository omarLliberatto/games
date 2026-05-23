import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { GetCasinoBetsReportDto } from "./dto/get-casino-bets-report.dto";
import { GetCasinoBetsReportQuery } from "./queries/impl/get-casino-bets-report.query";
import {
  RequireAuthorizer,
  RequirePermissions,
} from "src/submodules/sm-play-common";

@Controller("games/reports/casino-bets")
@RequireAuthorizer("USERS")
@RequirePermissions("CASINO_BET_REPORT_READ")
export class CasinoBetsReportController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  async getCasinoBets(@Query() queryDto: GetCasinoBetsReportDto) {
    return this.queryBus.execute(new GetCasinoBetsReportQuery(queryDto));
  }
}
