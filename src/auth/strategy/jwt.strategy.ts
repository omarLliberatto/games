import { Injectable, UnauthorizedException, Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

import { USER_ID } from '../services/auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject(config.KEY) private configService: ConfigType<typeof config>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.auth.JWT_SECRET,
    });
  }

  async validate(payload: { id: string }) {
    if (payload.id !== USER_ID)
      throw new UnauthorizedException('Invalid Credentials');
    return payload;
  }
}
