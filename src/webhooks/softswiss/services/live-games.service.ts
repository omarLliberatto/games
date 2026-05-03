import { Injectable, Inject } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { config } from 'src/config';

import { Client, createClient, Interceptor } from '@connectrpc/connect';
import { createGrpcTransport } from '@connectrpc/connect-node';

import { LiveGamesService } from 'src/gen/softswiss-live-games_connect';
import { DetailsRequest } from 'src/gen/softswiss-live-games_pb';

const loggingInterceptor: Interceptor = (next) => async (req) => {
  console.log('=============== NUEVA REQUEST SALIENTE ===============');
  console.log(`Servicio: ${req.service.typeName}`);
  console.log(`Método: ${req.method.name}`);

  // Imprime las cabeceras (headers)
  console.log('Cabeceras (Headers):');
  for (const [key, value] of req.header) {
    const loggedValue = key.toLowerCase() === 'authorization' ? '[redacted]' : value;
    console.log(`  ${key}: ${loggedValue}`);
  }

  // Imprime el cuerpo del mensaje (payload) en formato JSON
  if ('toJsonString' in req.message) {
    // Si es un objeto único, lo convertimos a JSON.
    console.log('Cuerpo (Payload):', req.message.toJsonString());
  } else {
    // Si es un stream, solo informamos que es un stream.
    console.log(
      'Cuerpo (Payload): Es un stream de mensajes, no se puede mostrar el contenido completo aquí.',
    );
  }
  console.log('====================================================');

  // Continúa con el envío de la solicitud
  return await next(req);
};

@Injectable()
export class LiveGamesGrpcService {
  private client: Client<typeof LiveGamesService>;

  constructor(
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private jwtService: JwtService,
  ) {
    const transport = createGrpcTransport({
      baseUrl: 'https://api.demo.livegames.a8r.games',
      httpVersion: '2',
      interceptors: [loggingInterceptor],
    });
    this.client = createClient(LiveGamesService, transport);
  }

  private generateJwtToken(): string {
    const payload = {
      iss: this.env.softswiss.CASINO_ID,
      iat: Math.floor(Date.now() / 1000),
    };
    const token = this.jwtService.sign(payload);
    return token;
  }

  async subscribeToGameDetails() {
    const token = this.generateJwtToken();

    const requestPayload = new DetailsRequest({
      providers: ['pragmaticexternal'],
      includeRaw: false,
    });

    console.log('📡 Enviando solicitud con cliente Connect y JWT');

    try {
      const stream = this.client.details(requestPayload, {
        headers: { Authorization: `Bearer ${token}` },
      });

      for await (const response of stream) {
        console.log(
          '✅ Conexión exitosa. Recibiendo datos:',
          response.tables.length,
          'mesas.',
        );
      }
    } catch (err) {
      console.error('❌ Error con el cliente Connect:', err);
    }
  }
}
