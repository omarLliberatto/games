import { HttpService } from '@nestjs/axios';
import { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';

import { config } from 'src/config';
import { createHmac } from 'crypto';
import axios from 'axios';

export class SignedHttpService extends HttpService {
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {
    super(
      axios.create({
        // baseURL: 'https://casino.demo.a8r.games/',
        baseURL: env.softswiss.HOST,
      }),
    );

    this.axiosRef.interceptors.request.use((config) => {
      if (config.data) {
        const body =
          typeof config.data === 'string'
            ? config.data
            : JSON.stringify(config.data);

        const signature = createHmac('sha256', this.env.softswiss.AUTH_TOKEN)
          .update(body)
          .digest('hex');

        config.headers.set('X-REQUEST-SIGN', signature);
      }

      return config;
    });

    this.axiosRef.interceptors.response.use((response) => response.data);
  }
}
