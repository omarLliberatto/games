import { Controller, Post, UseGuards, Req, Body } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';

import { AuthService } from 'src/auth/services/auth.service';
import { IsPublicApi } from 'src/auth/decorators/public-api.decorator';
import { SignInDto } from '../dtos/sign-in.dto';
import { SignInResponseDto } from '../dtos/sign-in-response.dto';
import { JwtRefreshGuard } from '../guard/jwt-refrest.guard';
import { LogoutResponseDto } from '../dtos/logout-response.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('sign-in')
  @IsPublicApi()
  @UseGuards(AuthGuard('local'))
  @ApiResponse({ status: 200, type: SignInResponseDto })
  login(@Body() signInDto: SignInDto) {
    return this.authService.generateJWT(signInDto);
  }

  @Post('refresh')
  @IsPublicApi()
  @ApiBearerAuth('refresh-token')
  @UseGuards(JwtRefreshGuard)
  @ApiResponse({ status: 200, type: SignInResponseDto })
  async refreshToken(@Req() req) {
    return this.authService.refreshToken(req.user);
  }

  @Post('logout')
  @ApiBearerAuth('access-token')
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  async logout(@Req() req) {
    await this.authService.logout(req.user.id);
    return { message: 'Logged out successfully' };
  }
}
