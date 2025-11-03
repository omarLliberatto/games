import { GetCasinoBetsReportDto } from "../../dto/get-casino-bets-report.dto";

export class GetCasinoBetsReportQuery {
  constructor(public readonly filters: GetCasinoBetsReportDto) {}
}