import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class SignInDto {
  @ApiProperty({ example: 'example@example.com' })
  @IsString()
  username: string;

  @ApiProperty({ example: 'your_password 123' })
  @IsString()
  @MinLength(8)
  password: string;
}
