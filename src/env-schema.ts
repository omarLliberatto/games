import * as Joi from 'joi';

export const EnvSchema = Joi.object({
  HTTP_PORT: Joi.number().default(2001),
  DATABASE_URL: Joi.string().required(),
  INTERNAL_API_SECRET: Joi.string().required(),
});
