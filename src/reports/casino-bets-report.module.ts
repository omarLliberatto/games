import { Module } from "@nestjs/common";
import { CqrsModule } from "@nestjs/cqrs";
import { PrismaModule } from "src/prisma/prisma.module";
import { CasinoBetsReportController } from "./casino-bets-report.controller";
import { GetCasinoBetsReportQueryHandler } from "./queries/handlers/get-casino-bets-report.query-handler";

const QueryHandlers = [GetCasinoBetsReportQueryHandler];

@Module({
  imports: [CqrsModule, PrismaModule],
  controllers: [CasinoBetsReportController],
  providers: [...QueryHandlers],
})
export class CasinoBetsReportModule {}