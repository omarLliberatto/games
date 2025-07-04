import { PrismaClient } from '@prisma/client';
import { User } from '@prisma/client';
import { createHash } from 'crypto';

const hash = (value: string) => {
  return createHash('md5').update(value).digest('hex');
};

export async function seedUsers(prisma: PrismaClient) {
  return prisma.user
    .upsert({
      where: { username: 'admin@orbitalsolutions.dev' },
      update: {},
      create: {
        name: 'Orbital',
        lastName: 'Admin',
        username: 'admin@vextar.lat',
        password: hash('adminp4ss'),
        email: 'admin@vextar.lat',
      },
    })
    .then(() => {
      console.log('- Users seed created successfully');
    });
}
