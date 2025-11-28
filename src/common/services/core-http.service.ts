import { HttpService } from '@nestjs/axios';
import { ConfigType } from '@nestjs/config';
import { Inject, Injectable } from '@nestjs/common';
import { config } from 'src/config';
import axios from 'axios';

@Injectable()
export class CoreHttpService extends HttpService {
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {
    super(
      axios.create({
        baseURL: env.core.SERVICE_URL,
        timeout: 10000,
      }),
    );

    // Interceptor para loggear requests
    this.axiosRef.interceptors.request.use((config) => {
      return config;
    });

    // Interceptor para loggear responses
    this.axiosRef.interceptors.response.use(
      (response) => {
        return response;
      },
      (error) => {
        console.error('\n❌ [CoreHttpService] Error en request:');
        if (error.response) {
          console.error('   Status:', error.response.status);
          console.error(
            '   Data:',
            JSON.stringify(error.response.data, null, 2),
          );
        } else if (error.request) {
          console.error('   No se recibió respuesta del servidor');
          console.error('   Request config:', {
            url: error.config?.url,
            baseURL: error.config?.baseURL,
            method: error.config?.method,
          });
        } else {
          console.error('   Error:', error.message);
        }
        return Promise.reject(error);
      },
    );
  }
}
