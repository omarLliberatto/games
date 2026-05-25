/**
 * Ventana de disponibilidad para promociones (Bonus, PromoCampaign).
 *
 * Reglas de evaluación (en orden):
 *   1. Si schedule es null/undefined → siempre disponible.
 *   2. Si daysOfWeek o specificDates definidos → hoy (en TZ del tenant)
 *      debe estar en alguno (OR). Si ambos están vacíos, salta este check.
 *   3. Si timeRange definido → hora local debe caer en [start, end). Soporta
 *      cruce de medianoche (end < start).
 */

const DAY_OF_WEEK_NAMES_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const HHMM_PATTERN = /^([0-1]\d|2[0-3]):([0-5]\d)$/;
const YYYY_MM_DD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type AvailabilitySchedule = {
  daysOfWeek?: number[];
  specificDates?: string[];
  timeRange?: { start: string; end: string };
  dateRange?: { start: string; end: string };
};

export type EvaluateResult = {
  available: boolean;
  reason?: 'day_not_allowed' | 'outside_time_range' | 'before_range' | 'after_range';
};

export function validateScheduleShape(value: unknown): AvailabilitySchedule | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('availabilitySchedule must be an object.');
  }

  const result: AvailabilitySchedule = {};
  const raw = value as Record<string, unknown>;

  if (raw.daysOfWeek !== undefined && raw.daysOfWeek !== null) {
    if (!Array.isArray(raw.daysOfWeek)) {
      throw new Error('availabilitySchedule.daysOfWeek must be an array.');
    }
    const days = raw.daysOfWeek as unknown[];
    const seen = new Set<number>();
    for (const day of days) {
      if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) {
        throw new Error('availabilitySchedule.daysOfWeek must contain integers 0..6.');
      }
      seen.add(day);
    }
    if (seen.size > 0) result.daysOfWeek = [...seen].sort();
  }

  if (raw.specificDates !== undefined && raw.specificDates !== null) {
    if (!Array.isArray(raw.specificDates)) {
      throw new Error('availabilitySchedule.specificDates must be an array.');
    }
    const dates = raw.specificDates as unknown[];
    const seen = new Set<string>();
    for (const date of dates) {
      if (typeof date !== 'string' || !YYYY_MM_DD_PATTERN.test(date)) {
        throw new Error('availabilitySchedule.specificDates must contain YYYY-MM-DD strings.');
      }
      const [y, m, d] = date.split('-').map(Number);
      const probe = new Date(Date.UTC(y, m - 1, d));
      if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
        throw new Error(`availabilitySchedule.specificDates contains invalid date: ${date}`);
      }
      seen.add(date);
    }
    if (seen.size > 0) result.specificDates = [...seen].sort();
  }

  if (raw.timeRange !== undefined && raw.timeRange !== null) {
    if (typeof raw.timeRange !== 'object' || Array.isArray(raw.timeRange)) {
      throw new Error('availabilitySchedule.timeRange must be an object.');
    }
    const tr = raw.timeRange as Record<string, unknown>;
    if (typeof tr.start !== 'string' || !HHMM_PATTERN.test(tr.start)) {
      throw new Error('availabilitySchedule.timeRange.start must match HH:mm.');
    }
    if (typeof tr.end !== 'string' || !HHMM_PATTERN.test(tr.end)) {
      throw new Error('availabilitySchedule.timeRange.end must match HH:mm.');
    }
    if (tr.start === tr.end) {
      throw new Error('availabilitySchedule.timeRange.start and end must differ.');
    }
    result.timeRange = { start: tr.start, end: tr.end };
  }

  if (raw.dateRange !== undefined && raw.dateRange !== null) {
    if (typeof raw.dateRange !== 'object' || Array.isArray(raw.dateRange)) {
      throw new Error('availabilitySchedule.dateRange must be an object.');
    }
    const dr = raw.dateRange as Record<string, unknown>;
    for (const key of ['start', 'end'] as const) {
      const val = dr[key];
      if (typeof val !== 'string' || !YYYY_MM_DD_PATTERN.test(val)) {
        throw new Error(`availabilitySchedule.dateRange.${key} must match YYYY-MM-DD.`);
      }
      const [y, m, d] = val.split('-').map(Number);
      const probe = new Date(Date.UTC(y, m - 1, d));
      if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
        throw new Error(`availabilitySchedule.dateRange.${key} is not a real date: ${val}`);
      }
    }
    if ((dr.start as string) > (dr.end as string)) {
      throw new Error('availabilitySchedule.dateRange.start must be <= end.');
    }
    result.dateRange = { start: dr.start as string, end: dr.end as string };
  }

  if (
    result.daysOfWeek === undefined &&
    result.specificDates === undefined &&
    result.timeRange === undefined &&
    result.dateRange === undefined
  ) {
    return null;
  }

  return result;
}

function getZonedParts(now: Date, timezone: string): { dayOfWeek: number; dateString: string; minutes: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map((p) => [p.type, p.value]));
  const dateString = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dayOfWeek = weekdayMap[parts.weekday];
  return { dayOfWeek, dateString, minutes };
}

function parseHHMM(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function evaluateSchedule(
  schedule: AvailabilitySchedule | null | undefined,
  now: Date,
  timezone: string,
): EvaluateResult {
  if (!schedule) return { available: true };

  const { dayOfWeek, dateString, minutes } = getZonedParts(now, timezone);

  if (schedule.dateRange) {
    if (dateString < schedule.dateRange.start) return { available: false, reason: 'before_range' };
    if (dateString > schedule.dateRange.end) return { available: false, reason: 'after_range' };
  }

  const hasDayList = schedule.daysOfWeek && schedule.daysOfWeek.length > 0;
  const hasDateList = schedule.specificDates && schedule.specificDates.length > 0;

  if (hasDayList || hasDateList) {
    const matchesDay = hasDayList ? schedule.daysOfWeek!.includes(dayOfWeek) : false;
    const matchesDate = hasDateList ? schedule.specificDates!.includes(dateString) : false;
    if (!matchesDay && !matchesDate) {
      return { available: false, reason: 'day_not_allowed' };
    }
  }

  if (schedule.timeRange) {
    const startMin = parseHHMM(schedule.timeRange.start);
    const endMin = parseHHMM(schedule.timeRange.end);
    const inside =
      endMin > startMin
        ? minutes >= startMin && minutes < endMin
        : // cruza medianoche
          minutes >= startMin || minutes < endMin;
    if (!inside) return { available: false, reason: 'outside_time_range' };
  }

  return { available: true };
}

/**
 * Mensaje human-readable para mostrar al jugador cuando una promo no está
 * disponible. Indica los días/fechas/horario en los que sí lo está.
 */
export function describeScheduleForPlayer(schedule: AvailabilitySchedule | null | undefined): string {
  if (!schedule) return 'Esta promoción está disponible.';

  const parts: string[] = [];

  const hasDayList = schedule.daysOfWeek && schedule.daysOfWeek.length > 0;
  const hasDateList = schedule.specificDates && schedule.specificDates.length > 0;

  if (hasDayList) {
    const names = schedule.daysOfWeek!
      .slice()
      .sort()
      .map((d) => DAY_OF_WEEK_NAMES_ES[d]);
    parts.push(joinSpanishList(names, 'los '));
  }

  if (hasDateList) {
    const formatted = schedule.specificDates!.map(formatDateEs);
    parts.push(`el ${joinSpanishList(formatted, '')}`);
  }

  let base: string;
  if (parts.length === 0) {
    if (schedule.dateRange) {
      base = `Esta promoción solo está disponible entre el ${formatDateEs(schedule.dateRange.start)} y el ${formatDateEs(schedule.dateRange.end)}`;
    } else {
      base = 'Esta promoción no está disponible en este momento.';
    }
  } else {
    base = `Esta promoción solo está disponible ${parts.join(', y ')}`;
    if (schedule.dateRange) {
      base += `, entre el ${formatDateEs(schedule.dateRange.start)} y el ${formatDateEs(schedule.dateRange.end)}`;
    }
  }

  if (schedule.timeRange) {
    base += ` de ${schedule.timeRange.start} a ${schedule.timeRange.end}`;
  }

  if (!base.endsWith('.')) base += '.';
  return base;
}

function joinSpanishList(items: string[], prefix: string): string {
  if (items.length === 0) return '';
  if (items.length === 1) return `${prefix}${items[0]}`;
  if (items.length === 2) return `${prefix}${items[0]} y ${items[1]}`;
  return `${prefix}${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function formatDateEs(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const monthsEs = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return `${d} de ${monthsEs[m - 1]}${y === new Date().getUTCFullYear() ? '' : ` de ${y}`}`;
}
