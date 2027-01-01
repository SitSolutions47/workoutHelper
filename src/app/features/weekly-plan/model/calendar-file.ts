import { weekdayOf } from './plan-item';

export interface CalendarEvent {
  /** Stays the same, so importing a changed plan updates the event instead of adding another. */
  readonly id: string;
  /** 0 is Monday. */
  readonly day: number;
  /** Local time as `hh:mm`. */
  readonly time: string;
  readonly title: string;
  readonly seconds: number;
}

interface CalendarOptions {
  readonly now: Date;
  readonly reminderMinutes: number;
  /** Address of the app, shown in the event. */
  readonly url: string;
}

const DEFAULT_SECONDS = 3600;
const MAX_LINE_BYTES = 75;

/** An iCalendar file with an event per training that repeats every week, each with a reminder. */
export function buildCalendar(
  events: readonly CalendarEvent[],
  { now, reminderMinutes, url }: CalendarOptions,
): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Workout Helper//Weekly plan//EN',
    'CALSCALE:GREGORIAN',
    ...events.flatMap((event) => [
      'BEGIN:VEVENT',
      `UID:${event.id}@workout-helper`,
      `DTSTAMP:${stamp}`,
      // Without a time zone it means the local time, wherever the phone is.
      `DTSTART:${localDateTime(nextOccurrence(event, now))}`,
      `DURATION:PT${Math.max(1, Math.round((event.seconds || DEFAULT_SECONDS) / 60))}M`,
      'RRULE:FREQ=WEEKLY',
      `SUMMARY:${escapeText(event.title)}`,
      `URL:${url}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(event.title)}`,
      `TRIGGER:-PT${reminderMinutes}M`,
      'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.flatMap(fold).join('\r\n') + '\r\n';
}

/** The first time the event takes place after `now`. */
function nextOccurrence({ day, time }: CalendarEvent, now: Date): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const at = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hours, minutes);
  const days = (day - weekdayOf(now) + 7) % 7;
  return at(days) > now ? at(days) : at(days + 7);
}

function localDateTime(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`;
  return `${day}T${two(date.getHours())}${two(date.getMinutes())}00`;
}

function escapeText(text: string): string {
  return text.replace(/[\\;,]/g, '\\$&').replace(/\s*\n\s*/g, '\\n');
}

/** Long lines go on in the next one, which then starts with a space. */
function fold(line: string): string[] {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let part = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > MAX_LINE_BYTES) {
      parts.push(part);
      part = ' ';
      bytes = 1;
    }
    part += character;
    bytes += size;
  }
  return [...parts, part];
}
