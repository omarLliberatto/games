import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { SignInDto } from '../dtos/sign-in.dto';
import { PlayerPayload } from '../dtos/user-payload';

export const USER_ID = 'fa4c38c3-4398-4dda-9ae4-4116d5ea5a28';
export const USERNAME = 'stg@orbitalsolutions.dev';
export const PASSWORD = 'stg-games-p4ssw0rd';

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async validateUser(
    username: string,
    password: string,
  ): Promise<PlayerPayload> {
    username = username.toLowerCase().trim();
    const isMatch = username === USERNAME && password === PASSWORD;

    if (!isMatch)
      throw new UnauthorizedException('Incorrect username or password');
    return {
      id: USER_ID,
      username: USERNAME,
      fullName: 'Player Stg',
      role: 'PLAYER',
    };
  }

  async generateJWT(signInDto: SignInDto) {
    const user = await this.validateUser(
      signInDto.username,
      signInDto.password,
    );

    const payload = this.generatePayload(user);

    return payload;
  }

  private generatePayload(user: PlayerPayload) {
    const expiresInString = this.configService.get<string>('JWT_EXPIRES_IN');

    const accessToken = this.jwtService.sign(
      { id: user.id },
      { expiresIn: parseInt(expiresInString, 10) },
    );

    return {
      accessToken,
      user,
    };
  }
}
