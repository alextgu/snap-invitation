export type AvailabilitySlot = {
  startAt: string;
  localDate: string;
  localHour: number;
};

export type SlotGenerationInput = {
  timezone: string;
  candidateDates: string[];
  dailyStartHour: number;
  dailyEndHour: number;
};

type LocalDateTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
};

function formatter(timezone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
}

function renderedLocalParts(date: Date, timeFormatter: Intl.DateTimeFormat): LocalDateTime {
  const parts = timeFormatter.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day"), hour: value("hour") };
}

function sameLocalDateTime(left: LocalDateTime, right: LocalDateTime): boolean {
  return left.year === right.year && left.month === right.month && left.day === right.day && left.hour === right.hour;
}

function localDateTimeToInstant(local: LocalDateTime, timeFormatter: Intl.DateTimeFormat): Date | null {
  const utcGuess = Date.UTC(local.year, local.month - 1, local.day, local.hour);
  let candidate = new Date(utcGuess);

  // Re-reading the offset at the corrected instant crosses DST boundaries without
  // ever interpreting a local wall-clock time in the server's timezone.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const rendered = renderedLocalParts(candidate, timeFormatter);
    const offset = Date.UTC(rendered.year, rendered.month - 1, rendered.day, rendered.hour) - candidate.getTime();
    candidate = new Date(utcGuess - offset);
    if (sameLocalDateTime(renderedLocalParts(candidate, timeFormatter), local)) return candidate;
  }

  return null;
}

function parseLocalDate(date: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function generateSlots(input: SlotGenerationInput): AvailabilitySlot[] {
  const timeFormatter = formatter(input.timezone);
  const slots: AvailabilitySlot[] = [];

  for (const localDate of [...new Set(input.candidateDates)]) {
    const date = parseLocalDate(localDate);
    if (!date) continue;
    const [year, month, day] = date;
    for (let localHour = input.dailyStartHour; localHour < input.dailyEndHour; localHour += 1) {
      const instant = localDateTimeToInstant({ year, month, day, hour: localHour }, timeFormatter);
      if (instant) slots.push({ startAt: instant.toISOString(), localDate, localHour });
    }
  }

  return slots;
}

export function isValidLockWindow(candidateSlotStarts: readonly string[], startAt: string, durationHours: number): boolean {
  if (!Number.isInteger(durationHours) || durationHours < 1) return false;
  const available = new Set(candidateSlotStarts);
  const start = Date.parse(startAt);
  if (!Number.isFinite(start) || !available.has(startAt)) return false;

  for (let hour = 1; hour < durationHours; hour += 1) {
    if (!available.has(new Date(start + hour * 60 * 60 * 1000).toISOString())) return false;
  }
  return true;
}
