import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { HashService } from '@common/services/hash.service';
import { PrismaService } from '@db/prisma/prisma.service';

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(
    private hashService: HashService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: process.env.JWT_SECRET,
      passReqToCallback: true,
    });
  }

  async validate(req, payload) {
    const refreshToken = req.get('Authorization')?.replace('Bearer ', '');
    if (!refreshToken)
      throw new UnauthorizedException('Refresh Token is Missing');

    const user = await this.prisma.user.findUnique({
      where: { id: payload.id },
    });

    if (!user) throw new UnauthorizedException('Invalid Refresh Token');

    const isMatch = await this.hashService.checkPassword(
      refreshToken,
      user.refreshToken,
    );
    if (!isMatch) throw new UnauthorizedException('Invalid Refresh Token');

    const { password, refreshToken: _, ...userWithoutSensitiveData } = user;

    return userWithoutSensitiveData;
  }
}
