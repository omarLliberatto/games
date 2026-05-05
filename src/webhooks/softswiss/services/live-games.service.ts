import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { config } from 'src/config';

import { Client, createClient, Interceptor } from '@connectrpc/connect';
import { createGrpcTransport } from '@connectrpc/connect-node';

import { DetailsRequest } from 'src/gen/softswiss-live-games_pb';
import { LiveGamesService } from 'src/gen/softswiss-live-games_connect';

const liveGamesGrpcLogger = new Logger('LiveGamesGrpcService');

const loggingInterceptor: Interceptor = (next) => async (req) => {
  const headers = Object.fromEntries(
    Array.from(req.header).map(([key, value]) => [
      key,
      key.toLowerCase() === 'authorization' ? '[REDACTED]' : value,
    ]),
  );
  const payload =
    'toJsonString' in req.message
      ? req.message.toJsonString()
      : '[stream payload]';

  liveGamesGrpcLogger.log(
    `[SOFTSWISS LIVE GAMES] outbound grpc request ${JSON.stringify({
      service: req.service.typeName,
      method: req.method.name,
      headers,
      payload,
    })}`,
  );

  return await next(req);
};

@Injectable()
export class LiveGamesGrpcService {
  private readonly logger = new Logger(LiveGamesGrpcService.name);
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

    this.logger.log('[SOFTSWISS LIVE GAMES] subscribing with Connect client');

    try {
      const stream = this.client.details(requestPayload, {
        headers: { Authorization: `Bearer ${token}` },
      });

      for await (const response of stream) {
        this.logger.log(
          `[SOFTSWISS LIVE GAMES] details received ${JSON.stringify({
            tableCount: response.tables.length,
          })}`,
        );
      }
    } catch (err) {
      this.logger.error(
        `[SOFTSWISS LIVE GAMES] Connect client error ${JSON.stringify({
          error:
            err instanceof Error
              ? { name: err.name, message: err.message }
              : err,
        })}`,
      );
    }
  }
}
