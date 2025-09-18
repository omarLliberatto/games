import { Controller, Post, UseGuards, Body } from '@nestjs/common';
import { ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';

import { AuthService } from 'src/auth/services/auth.service';
import { IsPublicApi } from '../decorators/public-api.decorator';

import { SignInDto } from '../dtos/sign-in.dto';
import { SignInResponseDto } from '../dtos/sign-in-response.dto';

@ApiTags('Auth')
@Controller('auth')
@ApiSecurity('x-api-key')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('sign-in')
  @IsPublicApi()
  @UseGuards(AuthGuard('local'))
  @ApiResponse({ status: 200, type: SignInResponseDto })
  login(@Body() signInDto: SignInDto) {
    return this.authService.generateJWT(signInDto);
  }
}
