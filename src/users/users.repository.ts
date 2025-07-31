import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PrismaService } from '@db/prisma/prisma.service';
import { HashService } from 'src/common/services/hash.service';

@Injectable()
export class UsersRepository {
  private readonly nonSensitive = {
    id: true,
    name: true,
    lastName: true,
    username: true,
    email: true,
    createdAt: true,
    updatedAt: true,
  };

  constructor(
    private prisma: PrismaService,
    private hashService: HashService,
  ) {}

  async findAll() {
    return this.prisma.user.findMany({
      select: this.nonSensitive,
    });
  }

  async findByUsername(username: string) {
    return this.prisma.user.findUnique({
      where: { username },
    });
  }

  async findOne(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: this.nonSensitive,
    });
  }

  async create(data: CreateUserDto) {
    return this.prisma.user.create({
      data: {
        ...data,
        password: this.hashService.hashPassword(data.password),
      },
    });
  }

  async update(id: string, data: UpdateUserDto) {
    return this.prisma.user.update({
      where: { id },
      data: {
        ...data,
        password: this.hashService.hashPassword(data.password),
      },
    });
  }

  async updateRefreshToken(id: string, token: string | null) {
    const refreshToken = token ? this.hashService.hashPassword(token) : null;

    return this.prisma.user.update({
      where: { id },
      data: { refreshToken },
    });
  }

  async remove(id: string) {
    return this.prisma.user.delete({
      where: { id },
    });
  }
}
