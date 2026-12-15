/**
 * A small iCalendar (RFC 5545) writer for all-day reminders. Pure and dependency-free, so the
 * planner builds the file in the browser (nothing is sent anywhere) and tests can check it
 * line by line.
 */
import { addDays, type Iso } from './planner';

export interface IcsEvent {
  /** Unique within the file and stable for the same plan, so re-importing updates instead of duplicating. */
  uid: string;
  /** All-day event on this calendar date. */
  date: Iso;
  summary: string;
  description?: string;
  url?: string;
  /** Adds an alarm at 09:00 the day before. Apple Calendar and Outlook use it; Google Calendar ignores alarms in imported files. */
  remind?: boolean;
}

export interface IcsCalendar {
  /** Calendar name shown by some apps when importing. */
  name: string;
  events: readonly IcsEvent[];
  /** When the file was made (DTSTAMP). */
  now: Date;
  /** Host used to make UIDs globally unique, e.g. "bloomora.example". */
  domain: string;
}

/** Escapes a TEXT value (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

const utf8Length = (codePoint: number): number => (codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4);

/**
 * Folds a content line so no physical line is longer than 75 octets (RFC 5545 §3.1). Vietnamese
 * text is mostly multi-byte, so this counts UTF-8 bytes and never splits a character.
 */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const n = utf8Length(ch.codePointAt(0)!);
    if (bytes + n > 75) {
      parts.push(current);
      current = ' '; // a continuation line starts with one space, which counts towards its 75 octets
      bytes = 1;
    }
    current += ch;
    bytes += n;
  }
  parts.push(current);
  return parts.join('\r\n');
}

/** "2026-10-29" -> "20261029" */
const dateValue = (iso: Iso): string => iso.replace(/-/g, '');

/** UTC date-time in basic format, e.g. "20261215T084500Z". */
export function stampValue(d: Date): string {
  return d.toISOString().replace(/\.\d{3}/, '').replace(/[-:]/g, '');
}

export function buildIcs(cal: IcsCalendar): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bloomora//Bloom planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(cal.name)}`,
  ];
  const stamp = stampValue(cal.now);
  for (const e of cal.events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@${cal.domain}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateValue(e.date)}`,
      `DTEND;VALUE=DATE:${dateValue(addDays(e.date, 1))}`,
      `SUMMARY:${escapeText(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    // An all-day reminder should not mark the visitor as busy.
    lines.push('TRANSP:TRANSPARENT');
    if (e.remind) {
      // All-day events start at 00:00, so 15 hours before is 09:00 the previous day.
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', `DESCRIPTION:${escapeText(e.summary)}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
