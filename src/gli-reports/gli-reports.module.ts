import { Module } from '@nestjs/common';
import { GLIReportsController } from './gli-reports.controller';
import { DatabaseModule } from '@db/database.module';
import { GLIReportsService } from './gli-reports.service';
import { GLIReportsRepository } from './gli-reports.repository';

@Module({
  imports: [DatabaseModule],
  controllers: [GLIReportsController],
  providers: [GLIReportsService, GLIReportsRepository],
  exports: [GLIReportsService],
})
export class GLIReportsModule {}
