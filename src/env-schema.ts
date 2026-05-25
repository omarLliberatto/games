import * as Joi from 'joi';

export const EnvSchema = Joi.object({
  HTTP_PORT: Joi.number().default(2001),
  DATABASE_URL: Joi.string().required(),
  INTERNAL_API_SECRET: Joi.string().required(),
  // Day on which `bet_amount_cash` / `win_amount_cash` started being populated
  // for SoftSwiss webhooks. The GLI regulatory report rejects ranges that fall
  // entirely before this date and clamps the effective `from` for partial
  // ranges (see `applyCashPromoCutoff`). Required so misconfiguration fails at
  // boot instead of at request time.
  GLI_CASH_PROMO_CUTOFF_DATE: Joi.date().iso().required(),
});
