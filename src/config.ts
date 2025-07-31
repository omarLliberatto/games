import { registerAs } from '@nestjs/config';

const config = registerAs('config', () => {
  return {
    HTTP_PORT: process.env.HTTP_PORT,
    db: {
      DATABASE_URL: process.env.DATABASE_URL,
    },
    auth: {
      JWT_SECRET: process.env.JWT_SECRET,
      JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN,
      JWT_EXPIRES_IN_REFRESH: process.env.JWT_EXPIRES_IN_REFRESH,
    },
    softswiss: {
      AUTH_TOKEN: process.env.AUTH_TOKEN,
      HOST: process.env.SOFTSWISS_HOST,
    },
  };
});

export { config };
