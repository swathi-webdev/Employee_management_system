export interface OrgLocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateString: string; // YYYY-MM-DD
  dateOnlyUtc: Date; // YYYY-MM-DDT00:00:00.000Z for @db.Date columns
  minutesSinceMidnight: number;
}

export function getOrgLocalParts(now: Date, timeZone: string): OrgLocalParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });

  const parts = formatter.formatToParts(now);
  const map = new Map<string, string>();
  for (const part of parts) {
    if (part.type !== 'literal') {
      map.set(part.type, part.value);
    }
  }

  const year = Number(map.get('year'));
  const month = Number(map.get('month'));
  const day = Number(map.get('day'));
  const hour = Number(map.get('hour'));
  const minute = Number(map.get('minute'));
  const second = Number(map.get('second'));

  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const dateString = `${yyyy}-${mm}-${dd}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateString,
    dateOnlyUtc: new Date(`${dateString}T00:00:00.000Z`),
    minutesSinceMidnight: hour * 60 + minute
  };
}

export function parseCutoffMinutes(cutoffHHMM: string, graceMinutes = 0): number {
  const [hStr, mStr] = cutoffHHMM.split(':');
  const hours = Number(hStr ?? 10);
  const mins = Number(mStr ?? 0);
  return hours * 60 + mins + graceMinutes;
}

export function isAfterCutoff(
  now: Date,
  timeZone: string,
  cutoffHHMM: string,
  graceMinutes = 0
): { afterCutoff: boolean; localParts: OrgLocalParts; cutoffMinutes: number } {
  const localParts = getOrgLocalParts(now, timeZone);
  const cutoffMinutes = parseCutoffMinutes(cutoffHHMM, graceMinutes);
  const currentTotalSeconds = localParts.hour * 3600 + localParts.minute * 60 + localParts.second;
  const cutoffTotalSeconds = cutoffMinutes * 60 + 59; // inclusive of HH:MM minute
  return {
    afterCutoff: currentTotalSeconds > cutoffTotalSeconds,
    localParts,
    cutoffMinutes
  };
}
