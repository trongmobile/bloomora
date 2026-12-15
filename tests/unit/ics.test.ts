import { describe, expect, it } from 'vitest';
import { getFlower } from '../../src/data';
import { getDict } from '../../src/i18n';
import { countdownStory, countdownTitle } from '../../src/lib/clip/countdown';
import { buildIcs, escapeText, foldLine, stampValue } from '../../src/lib/ics';
import { plannerReminders, type ReminderText } from '../../src/lib/planner';

const bytes = (s: string) => new TextEncoder().encode(s).length;
const vi = getDict('vi').planner as unknown as ReminderText;
const en = getDict('en').planner as unknown as ReminderText;
const show = (iso: string) => iso.split('-').reverse().join('/');
const marigold = getFlower('marigold')!; // 50–100 days

describe('iCalendar text', () => {
  it('escapes the characters RFC 5545 reserves', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('folds long lines at 75 octets without splitting a Vietnamese character', () => {
    const line = `SUMMARY:${'Hạn bắt đầu cúc vạn thọ để chắc kịp Tết Nguyên Đán '.repeat(4)}`;
    const folded = foldLine(line);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(bytes(p)).toBeLessThanOrEqual(75);
    for (const p of parts.slice(1)) expect(p.startsWith(' ')).toBe(true);
    // Unfolding (remove CRLF + one space) gives the original line back.
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });

  it('leaves short lines alone', () => {
    expect(foldLine('BEGIN:VEVENT')).toBe('BEGIN:VEVENT');
  });

  it('formats DTSTAMP in UTC basic format', () => {
    expect(stampValue(new Date(Date.UTC(2026, 11, 15, 8, 45, 3, 123)))).toBe('20261215T084503Z');
  });
});

describe('buildIcs', () => {
  const ics = buildIcs({
    name: 'Bloomora: Cúc vạn thọ',
    now: new Date(Date.UTC(2026, 11, 15, 8, 0, 0)),
    domain: 'bloomora.example',
    events: [
      { uid: 'a', date: '2026-12-31', summary: 'Gieo, trồng', description: 'Một; hai', url: 'https://bloomora.example/vi/planner/?f=marigold', remind: true },
      { uid: 'b', date: '2027-02-06', summary: 'Tết' },
    ],
  });
  const lines = ics.split('\r\n');

  it('is a complete calendar with CRLF line endings', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(2);
    expect(lines.filter((l) => l === 'END:VEVENT')).toHaveLength(2);
  });

  it('writes all-day events that end the next day, even across a year', () => {
    expect(lines).toContain('DTSTART;VALUE=DATE:20261231');
    expect(lines).toContain('DTEND;VALUE=DATE:20270101');
    expect(lines).toContain('DTSTART;VALUE=DATE:20270206');
    expect(lines).toContain('DTEND;VALUE=DATE:20270207');
  });

  it('gives each event a unique UID on the site’s domain and a DTSTAMP', () => {
    expect(lines).toContain('UID:a@bloomora.example');
    expect(lines).toContain('UID:b@bloomora.example');
    expect(lines.filter((l) => l === 'DTSTAMP:20261215T080000Z')).toHaveLength(2);
  });

  it('escapes text and adds the alarm only where asked', () => {
    expect(lines).toContain('SUMMARY:Gieo\\, trồng');
    expect(lines).toContain('DESCRIPTION:Một\\; hai');
    expect(lines).toContain('URL:https://bloomora.example/vi/planner/?f=marigold');
    expect(lines.filter((l) => l === 'BEGIN:VALARM')).toHaveLength(1);
    expect(lines).toContain('TRIGGER:-PT15H');
  });
});

describe('plannerReminders', () => {
  const base = {
    flower: { id: marigold.id, name: 'Cúc vạn thọ', daysToBloom: marigold.daysToBloom },
    url: 'https://bloomora.example/vi/planner/?f=marigold&g=tet',
    text: vi,
    show,
  };

  it('without a goal: the start date and the bloom window', () => {
    const events = plannerReminders({ ...base, start: '2026-12-15', today: '2026-12-15' });
    expect(events.map((e) => [e.date, e.summary])).toEqual([
      ['2026-12-15', 'Gieo hoặc trồng Cúc vạn thọ'],
      ['2027-02-03', 'Cúc vạn thọ có thể bắt đầu nở từ hôm nay'],
      ['2027-03-25', 'Cúc vạn thọ: mốc nở muộn nhất theo ước tính'],
    ]);
    expect(events[0]!.description).toContain('03/02/2027 – 25/03/2027');
    expect(events[0]!.description).toContain(base.url);
  });

  it('with a goal: both start deadlines and the goal day, in date order', () => {
    const events = plannerReminders({ ...base, start: '2026-10-22', today: '2026-10-22', goal: { date: '2027-02-06', name: 'Tết Nguyên Đán' } });
    expect(events.map((e) => e.date)).toEqual(['2026-10-22', '2026-10-29', '2026-12-11', '2026-12-18', '2027-01-30', '2027-02-06']);
    expect(events[1]!.summary).toBe('Hạn bắt đầu Cúc vạn thọ để chắc kịp Tết Nguyên Đán');
    expect(events[3]!.summary).toBe('Hạn chót bắt đầu Cúc vạn thọ, vẫn còn cơ hội kịp Tết Nguyên Đán');
    expect(events[5]!.summary).toBe('Tết Nguyên Đán: ngày bạn muốn Cúc vạn thọ nở');
    expect(new Set(events.map((e) => e.uid)).size).toBe(events.length);
  });

  it('drops dates that have already passed', () => {
    const events = plannerReminders({ ...base, start: '2026-10-22', today: '2026-12-15', goal: { date: '2027-02-06', name: 'Tết' } });
    expect(events.every((e) => e.date >= '2026-12-15')).toBe(true);
    expect(events.map((e) => e.uid)).not.toContain('marigold-2026-10-22-start');
    expect(events.some((e) => e.summary.startsWith('Hạn chót'))).toBe(true); // 18/12 is still ahead
  });

  it('returns nothing when the whole plan is in the past', () => {
    expect(plannerReminders({ ...base, start: '2020-01-01', today: '2026-12-15' })).toEqual([]);
  });

  it('is written in the page language', () => {
    const events = plannerReminders({ ...base, text: en, flower: { ...base.flower, name: 'Marigold' }, start: '2026-12-15', today: '2026-12-15' });
    expect(events[0]!.summary).toBe('Sow or plant Marigold');
  });

  it('every reminder string exists in both languages', () => {
    for (const key of ['icsStart', 'icsSafe', 'icsLast', 'icsEarliest', 'icsLatest', 'icsGoal', 'icsDescription'] as const) {
      expect(vi[key], key).toBeTruthy();
      expect(en[key], key).toBeTruthy();
    }
  });
});

describe('countdown card', () => {
  const labels = getDict('vi').planner;

  it('counts down in words, and stops once the goal has passed', () => {
    expect(countdownTitle(53, labels)).toBe('Còn 53 ngày');
    expect(countdownTitle(1, labels)).toBe('Còn 1 ngày');
    expect(countdownTitle(0, labels)).toBe('Chính là hôm nay!');
    expect(countdownTitle(-1, labels)).toBeUndefined();
    expect(countdownTitle(2, getDict('en').planner)).toBe('2 days to go');
    expect(countdownTitle(1, getDict('en').planner)).toBe('1 day to go');
  });

  it('becomes a story frame with a bar only when there is something to measure', () => {
    const common = {
      kicker: 'Đếm ngược đến Tết',
      title: 'Còn 53 ngày',
      subtitle: 'Tặng mẹ',
      headline: 'Cúc vạn thọ',
      detail: 'Dự kiến nở 03/02 – 25/03',
      artInner: '<g/>',
      disclaimer: 'Minh họa',
      brandUrl: 'bloomora.example/vi/planner',
      tint: '#f90',
    };
    const withBar = countdownStory({ ...common, elapsed: 0.4 });
    expect(withBar.progress).toEqual({ value: 0.4, ticks: [] });
    expect(withBar.watermark).toBe('bloomora.example/vi/planner');
    expect(countdownStory(common).progress).toBeUndefined();
  });
});
