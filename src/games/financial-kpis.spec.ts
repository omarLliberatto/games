import { computeGamingKpis } from './financial-kpis';

describe('computeGamingKpis', () => {
  it.each([
    {
      name: 'A - solo dinero real',
      input: { ar: 1000, ab: 0, pr: 700, pb: 0, rollover: 0, fs: 0 },
      expected: { ggrTotal: 300, ggrReal: 300, ngr: 300 },
    },
    {
      name: 'B - real + bonus sin rollover',
      input: { ar: 1000, ab: 300, pr: 700, pb: 150, rollover: 0, fs: 0 },
      expected: { ggrTotal: 450, ggrReal: 300, ngr: 300 },
    },
    {
      name: 'C - bonus convertido por rollover',
      input: { ar: 1000, ab: 300, pr: 700, pb: 150, rollover: 80, fs: 0 },
      expected: { ggrTotal: 450, ggrReal: 300, ngr: 220 },
    },
    {
      name: 'D - free spins promocionales reales',
      input: { ar: 1000, ab: 0, pr: 700, pb: 0, rollover: 0, fs: 50 },
      expected: { ggrTotal: 300, ggrReal: 300, ngr: 250 },
    },
    {
      name: 'E - bonus + rollover + free spins',
      input: { ar: 1000, ab: 300, pr: 700, pb: 150, rollover: 80, fs: 20 },
      expected: { ggrTotal: 450, ggrReal: 300, ngr: 200 },
    },
  ])('$name', ({ input, expected }) => {
    expect(computeGamingKpis(input)).toEqual(expected);
  });

  // Contrato Opción 1: AR/AB/PR/PB son montos PUROS de game_session_transactions;
  // Rollover y FS se restan UNA sola vez aparte. Este test bloquea regresiones donde
  // alguien sume Rollover/FS dentro de PR (lo cual produciría doble descuento en NGR).
  it('F - el helper no double-cuenta Rollover ni FS', () => {
    const base = { ar: 1000, ab: 300, pr: 700, pb: 150 };

    const sinExtras = computeGamingKpis({ ...base, rollover: 0, fs: 0 });
    const soloRollover = computeGamingKpis({ ...base, rollover: 80, fs: 0 });
    const soloFs = computeGamingKpis({ ...base, rollover: 0, fs: 50 });
    const ambos = computeGamingKpis({ ...base, rollover: 80, fs: 50 });

    expect(soloRollover.ggrReal).toBe(sinExtras.ggrReal);
    expect(soloFs.ggrReal).toBe(sinExtras.ggrReal);
    expect(ambos.ggrReal).toBe(sinExtras.ggrReal);

    expect(sinExtras.ngr - soloRollover.ngr).toBe(80);
    expect(sinExtras.ngr - soloFs.ngr).toBe(50);
    expect(sinExtras.ngr - ambos.ngr).toBe(130);
  });
});
