import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';

@Injectable()
export class HashService {
  hashPassword(data: string) {
    return createHash('md5').update(data).digest('hex');
  }

  checkPassword(data: string, hash: string) {
    return this.hashPassword(data) === hash;
  }
}
