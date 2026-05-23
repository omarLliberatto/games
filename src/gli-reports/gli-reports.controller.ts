import {
  Controller,
  Get,
  Post,
  Query,
  Logger,
  ParseUUIDPipe,
  Res,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { Response } from 'express';
import { GLIReportsService } from './gli-reports.service';
import {
  RequireAuthorizer,
  RequirePermissions,
} from 'src/submodules/sm-play-common';

@Controller('gli-reports')
@RequireAuthorizer('USERS')
@RequirePermissions('GLI_REPORT_READ')
@ApiTags('GLI Reports')
export class GLIReportsController {
  private readonly logger = new Logger(GLIReportsController.name);

  constructor(private gliReportsService: GLIReportsService) {}

  /**
   * GET /gli-reports
   * Obtiene reportes GLI para un rango de fechas
   */
  @Get()
  @ApiResponse({
    status: 200,
    description: 'Reportes GLI obtenidos exitosamente',
  })
  @ApiQuery({
    name: 'startDate',
    required: true,
    type: String,
    example: '2025-11-01',
  })
  @ApiQuery({
    name: 'endDate',
    required: true,
    type: String,
    example: '2025-11-30',
  })
  @ApiQuery({ name: 'gameId', required: false, type: String })
  async getReports(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('gameId') gameId?: string,
  ) {
    this.logger.log(`Consultando reportes GLI: ${startDate} - ${endDate}`);

    const start = new Date(startDate);
    const end = new Date(endDate);

    return this.gliReportsService.getReports(start, end, gameId);
  }

  /**
   * GET /gli-reports/export-csv
   * Exporta reportes GLI como archivo CSV
  */
  @Get('export-csv')
  @RequirePermissions('GLI_REPORT_EXPORT')
  @Header('Content-Type', 'text/csv')
  @ApiResponse({
    status: 200,
    description: 'Archivo CSV generado exitosamente',
  })
  @ApiQuery({
    name: 'startDate',
    required: true,
    type: String,
    example: '2025-11-01',
  })
  @ApiQuery({
    name: 'endDate',
    required: true,
    type: String,
    example: '2025-11-30',
  })
  @ApiQuery({ name: 'gameId', required: false, type: String })
  async exportCsv(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('gameId') gameId: string | undefined,
    @Res() res: Response,
  ) {
    this.logger.log(`Exportando reportes GLI a CSV: ${startDate} - ${endDate}`);

    const start = new Date(startDate);
    const end = new Date(endDate);

    // Obtener reportes
    const reports = await this.gliReportsService.getReports(start, end, gameId);

    // Generar CSV
    const csv = this.generateCSV(reports);

    // Configurar headers de respuesta
    const filename = `gli-reports-${startDate}-to-${endDate}.csv`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Enviar CSV
    res.send(csv);
  }

  /**
   * Genera el contenido CSV de los reportes
   */
  private generateCSV(reports: any[]): string {
    if (reports.length === 0) {
      return 'No hay datos para exportar';
    }

    // Definir headers del CSV según GLI 2.8.3
    const headers = [
      'Date',
      'Game Code',
      'Game Title',
      'Paytable ID',
      'Currency',
      'Status',
      'RTP Theoretical',
      'Released At',
      'Recalled At',
      'Games Played', // GLI (e)
      'Total Bet Cash', // GLI (f)
      'Total Win Cash', // GLI (g)
      'Total Bet Promo', // GLI (i)
      'Total Win Promo', // GLI (j)
      'Jackpot Win Amount', // GLI (h)
      'Jackpot Hits', // GLI (m)
      'Voided Amount', // GLI (k)
      'Non-Bet Purchases', // GLI (l)
    ];

    // Crear filas
    const rows = reports.map((report) => {
      return [
        this.formatDate(report.date),
        this.escapeCsv(report.gameCode),
        this.escapeCsv(report.game?.title || ''),
        this.escapeCsv(report.paytableId),
        report.currency,
        report.status,
        report.rtpTheoretical,
        this.formatDate(report.releasedAt),
        this.formatDate(report.recalledAt),
        report.gamesPlayed,
        this.formatNumber(report.totalBetCash),
        this.formatNumber(report.totalWinCash),
        this.formatNumber(report.totalBetPromo),
        this.formatNumber(report.totalWinPromo),
        this.formatNumber(report.jackpotWinAmount),
        report.jackpotHits || 0,
        this.formatNumber(report.voidedAmount),
        this.formatNumber(report.nonBetPurchases),
      ].join(',');
    });

    // Combinar headers y rows
    return [headers.join(','), ...rows].join('\n');
  }

  /**
   * Escapa caracteres especiales en CSV
   */
  private escapeCsv(value: string | null | undefined): string {
    if (!value) return '';
    const str = String(value);
    // Si contiene comas, comillas o saltos de línea, envolver en comillas
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  /**
   * Formatea números con 2 decimales
   */
  private formatNumber(value: number | string | null | undefined): string {
    if (value === null || value === undefined) return '0.00';
    return Number(value).toFixed(2);
  }

  /**
   * Formatea fechas en formato ISO
   */
  private formatDate(date: Date | string | null | undefined): string {
    if (!date) return '';
    return new Date(date).toISOString().split('T')[0];
  }

  /**
   * POST /gli-reports/generate
   * Genera reportes manualmente para una fecha específica
  */
  @Post('generate')
  @RequirePermissions('GLI_REPORT_GENERATE')
  @ApiResponse({ status: 200, description: 'Reportes generados exitosamente' })
  @ApiQuery({
    name: 'date',
    required: true,
    type: String,
    example: '2025-11-26',
  })
  async generateReports(@Query('date') date: string) {
    this.logger.log(`Generando reportes GLI manualmente para: ${date}`);

    const targetDate = new Date(date);
    const reportsGenerated =
      await this.gliReportsService.generateReportsForDate(targetDate);

    return {
      success: true,
      date: targetDate,
      reportsGenerated,
      message: `Se generaron ${reportsGenerated} reportes para ${date}`,
    };
  }

  /**
   * POST /gli-reports/regenerate
   * Regenera reportes para un rango de fechas
  */
  @Post('regenerate')
  @RequirePermissions('GLI_REPORT_GENERATE')
  @ApiResponse({
    status: 200,
    description: 'Reportes regenerados exitosamente',
  })
  @ApiQuery({
    name: 'startDate',
    required: true,
    type: String,
    example: '2025-11-01',
  })
  @ApiQuery({
    name: 'endDate',
    required: true,
    type: String,
    example: '2025-11-30',
  })
  async regenerateReports(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    this.logger.log(`Regenerando reportes GLI: ${startDate} - ${endDate}`);

    const start = new Date(startDate);
    const end = new Date(endDate);

    const totalReports = await this.gliReportsService.regenerateReportsForRange(
      start,
      end,
    );

    return {
      success: true,
      startDate: start,
      endDate: end,
      totalReports,
      message: `Se regeneraron ${totalReports} reportes`,
    };
  }

  /**
   * POST /gli-reports/generate-yesterday
   * Ejecuta manualmente el reporte del día anterior (mismo que el cron)
  */
  @Post('generate-yesterday')
  @RequirePermissions('GLI_REPORT_GENERATE')
  @ApiResponse({
    status: 200,
    description: 'Reporte del día anterior generado',
  })
  async generateYesterdayReport() {
    this.logger.log('Generando reporte del día anterior (trigger manual)');

    await this.gliReportsService.generateDailyReports();

    return {
      success: true,
      message: 'Reporte del día anterior generado exitosamente',
    };
  }
}
