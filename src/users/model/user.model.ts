import { User as DbType } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsEmail, IsUUID, IsDate } from 'class-validator';

export class User implements DbType {
  @ApiProperty({
    description: 'Unique identifier for the user',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  id: string;

  @ApiProperty({ description: 'First name of the user', example: 'John' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Last name of the user', example: 'Doe' })
  @IsString()
  lastName: string;

  @ApiProperty({ description: 'Username of the user', example: 'johndoe' })
  @IsString()
  username: string;

  @ApiProperty({
    description: 'Email address of the user',
    example: 'johndoe@example.com',
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    description: 'Password of the user',
    example: 's3cur3P4swword',
  })
  @IsString()
  password: string;

  @ApiProperty({
    description: 'Refresh token of the user',
    example: 'hashed-value',
  })
  refreshToken: string;

  @ApiProperty({
    description: 'Date when the user was created',
    example: '2024-03-07T12:34:56.789Z',
  })
  @IsDate()
  createdAt: Date;

  @ApiProperty({
    description: 'Date when the user was last updated',
    example: '2024-03-07T12:34:56.789Z',
  })
  @IsDate()
  updatedAt: Date;
}
