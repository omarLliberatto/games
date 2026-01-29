import { Injectable, NotFoundException } from '@nestjs/common';
import { ProducersRepository } from './producers.repository';

import { GetProducersListDto } from './dtos/get-producers-list.dto';

@Injectable()
export class ProducersService {
  constructor(private producersRepository: ProducersRepository) {}

  async getAll(params: GetProducersListDto, tenantId?: string) {
    return this.producersRepository.getAll(params, tenantId);
  }

  async getById(id: string) {
    const producer = await this.producersRepository.getById(id);
    if (!producer) {
      throw new NotFoundException(`Producer with ID ${id} not found`);
    }
    return producer;
  }

  async getByIds(ids: string[]) {
    if (!ids || ids.length === 0) {
      return [];
    }
    return this.producersRepository.getByIds(ids);
  }
}
