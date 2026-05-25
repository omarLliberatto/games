export type GamingKpiInput = {
  ar: number;
  ab: number;
  pr: number;
  pb: number;
  rollover?: number;
  fs?: number;
};

export type GamingKpiResult = {
  ggrTotal: number;
  ggrReal: number;
  ngr: number;
};

export function computeGamingKpis({
  ar,
  ab,
  pr,
  pb,
  rollover = 0,
  fs = 0,
}: GamingKpiInput): GamingKpiResult {
  const ggrTotal = ar + ab - (pr + pb);
  const ggrReal = ar - pr;

  return {
    ggrTotal,
    ggrReal,
    ngr: ggrReal - rollover - fs,
  };
}
