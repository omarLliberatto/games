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
      CASINO_ID: process.env.SOFTSWISS_CASINO_ID,
      AUTH_TOKEN: process.env.SOFTSWISS_AUTH_TOKEN,
      SCRIPT_URL: process.env.SOFTSWISS_SCRIPT_URL,
      HOST: process.env.SOFTSWISS_HOST,
    },
    players: {
      INTERNAL_SECRET: process.env.INTERNAL_API_SECRET,
      SERVICE_URL: process.env.PLAYERS_SERVICE_URL,
    },
    core: {
      SERVICE_URL: process.env.CORE_SERVICE_URL,
      API_KEY: process.env.INTERNAL_API_SECRET,
    },
    wallets: {
      SERVICE_URL: process.env.WALLETS_SERVICE_URL,
      INTERNAL_SECRET: process.env.INTERNAL_API_SECRET,
    },
    tenant: {
      DEFAULT_ID:
        process.env.DEFAULT_TENANT_ID ||
        'b2c3d4e5-f6a7-8901-2345-67890abcdef1',
    },
  };
});

export { config };
