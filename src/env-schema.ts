import * as Joi from 'joi';

export const EnvSchema = Joi.object({
  HTTP_PORT: Joi.number().default(2001),
  DATABASE_URL: Joi.string().required(),
  JWT_SECRET: Joi.string().required(),
  JWT_EXPIRES_IN: Joi.string().required(),
  JWT_EXPIRES_IN_REFRESH: Joi.string().required(),
});
