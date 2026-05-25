import * as Joi from 'joi';

export const EnvSchema = Joi.object({
  HTTP_PORT: Joi.number().default(2001),
  TRUST_PROXY: Joi.alternatives()
    .try(Joi.boolean(), Joi.number(), Joi.string())
    .default(false),
  DATABASE_URL: Joi.string().required(),
  INTERNAL_API_SECRET: Joi.string().required(),
  // Day on which `bet_amount_cash` / `win_amount_cash` started being populated
  // for SoftSwiss webhooks. When set, the GLI regulatory report rejects ranges
  // entirely before this date and clamps the effective `from` for partial
  // ranges (see `applyCashPromoCutoff`). Optional: leave unset in
  // staging/dev — the report still runs but does not protect against silent
  // subreporting of historical data. Set it in prod.
  GLI_CASH_PROMO_CUTOFF_DATE: Joi.date().iso().optional(),
});
