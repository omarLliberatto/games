import { Controller } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';

@Controller('softswiss')
export class SoftswissController {
  constructor(private readonly softswissService: SoftswissService) {}
}
