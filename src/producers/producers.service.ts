import { Injectable } from '@nestjs/common';
import { ProducersRepository } from './producers.repository';

import { GetProducersListDto } from './dtos/get-producers-list.dto';

@Injectable()
export class ProducersService {
  constructor(private producersRepository: ProducersRepository) {}

  async getAll(params: GetProducersListDto) {
    return this.producersRepository.getAll(params);
  }
}
