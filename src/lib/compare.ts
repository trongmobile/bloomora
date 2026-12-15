/**
 * Side-by-side comparison of two species on one shared clock of real days. Each species' own
 * time-lapse squeezes its life into the same playback length; here both run against the same
 * calendar, so a sunflower is done in a season while a cherry tree is still a sapling.
 * Every stage uses the middle of its estimated [min, max] range.
 */
import type { Lang, StageId, StageTiming } from '../data/types';
import { fmt } from '../i18n';
import { formatDays } from './duration';
import { buildTimeline, clamp01, positionAt, type Timeline } from './timelapse/timeline';

export interface DayTrack {
  timeline: Timeline;
  /** Middle of each stage's estimate, in days, in timeline order. */
  mids: number[];
  /** Whole life, start to the end of the last stage, in days. */
  total: number;
}

export function dayTrack(stages: readonly StageTiming[]): DayTrack {
  const timeline = buildTimeline(stages);
  const mids = timeline.segments.map((s) => (s.daysMin + s.daysMax) / 2);
  return { timeline, mids, total: mids.reduce((a, b) => a + b, 0) };
}

/** Playback progress (0..1 on the species' own timeline) `day` days after its start. */
export function progressAtDay(track: DayTrack, day: number): number {
  if (!(day > 0)) return 0;
  let before = 0;
  const last = track.mids.length - 1;
  for (let i = 0; i <= last; i++) {
    const mid = track.mids[i]!;
    const seg = track.timeline.segments[i]!;
    if (day < before + mid) {
      const local = mid > 0 ? (day - before) / mid : 1;
      return seg.start + clamp01(local) * (seg.end - seg.start);
    }
    before += mid;
  }
  return 1;
}

/** Day at a point inside a stage (local 0..1), or undefined when the species skips that stage. */
export function stageDay(track: DayTrack, stage: StageId, local = 0.5): number | undefined {
  let before = 0;
  for (let i = 0; i < track.mids.length; i++) {
    if (track.timeline.segments[i]!.id === stage) return before + clamp01(local) * track.mids[i]!;
    before += track.mids[i]!;
  }
  return undefined;
}

/** When the species is in full bloom (or blooming, for the few without a full-bloom stage). */
export function bloomDay(track: DayTrack): number {
  return stageDay(track, 'full-bloom') ?? stageDay(track, 'blooming') ?? track.total * 0.8;
}

/**
 * How the slider maps to days. "log" stretches the first weeks so a fast and a slow species are
 * both visible; "linear" gives every day the same width, which is the true proportion.
 */
export type Scale = 'log' | 'linear';
export const SCALES: readonly Scale[] = ['log', 'linear'];

export function dayAt(u: number, span: number, scale: Scale): number {
  const x = clamp01(u);
  if (span <= 0) return 0;
  return scale === 'linear' ? x * span : Math.expm1(x * Math.log1p(span));
}

export function uAt(day: number, span: number, scale: Scale): number {
  if (span <= 0) return 0;
  const d = Math.min(span, Math.max(0, day));
  return scale === 'linear' ? d / span : Math.log1p(d) / Math.log1p(span);
}

export interface Matchup {
  /** The side that reaches full bloom first. */
  fast: 'a' | 'b';
  /** Its full-bloom day. */
  day: number;
  /** Where the other one is on that day (progress on its own timeline). */
  otherProgress: number;
  /** How many times longer the slower species takes to first bloom (>= 1). */
  ratio: number;
}

/** The headline of a comparison: "when A is in full bloom, B is still …", and "B takes N times as long". */
export function matchup(a: { track: DayTrack; daysToBloom: readonly [number, number] }, b: { track: DayTrack; daysToBloom: readonly [number, number] }): Matchup {
  const dayA = bloomDay(a.track);
  const dayB = bloomDay(b.track);
  const fast = dayA <= dayB ? 'a' : 'b';
  const [f, s] = fast === 'a' ? [a, b] : [b, a];
  const mid = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const fastMid = mid(f.daysToBloom);
  return {
    fast,
    day: fast === 'a' ? dayA : dayB,
    otherProgress: progressAtDay(s.track, fast === 'a' ? dayA : dayB),
    ratio: fastMid > 0 ? Math.max(1, mid(s.daysToBloom) / fastMid) : 1,
  };
}

/** A species that makes a telling contrast with the given one: a slow tree for a fast flower, and the other way round. */
export function contrastFor(flower: { id: string; speedBand: 'fast' | 'medium' | 'slow' }): string {
  const pick = flower.speedBand === 'slow' ? 'sunflower' : 'cherry-blossom';
  return pick === flower.id ? 'marigold' : pick;
}

/** Pairs worth a look, offered as links under the comparison. */
export const SUGGESTED_PAIRS: readonly (readonly [string, string])[] = [
  ['sunflower', 'cherry-blossom'],
  ['marigold', 'mai'],
  ['tulip', 'lotus'],
  ['morning-glory', 'flame-tree'],
];

export interface ComparePair {
  a: string;
  b: string;
}

export function parseCompareQuery(search: string, ids: readonly string[], defaults: ComparePair): ComparePair {
  const q = new URLSearchParams(search);
  const a = q.get('a');
  const b = q.get('b');
  return { a: a && ids.includes(a) ? a : defaults.a, b: b && ids.includes(b) ? b : defaults.b };
}

/** "?a=…&b=…", or "" for the default pair so plain visits keep a clean URL. */
export function compareQuery(pair: ComparePair, defaults: ComparePair): string {
  if (pair.a === defaults.a && pair.b === defaults.b) return '';
  return `?${new URLSearchParams({ a: pair.a, b: pair.b }).toString()}`;
}

export interface MatchupSide {
  id: string;
  name: string;
  track: DayTrack;
  daysToBloom: readonly [number, number];
  /** Display name of each of the species' stages, in timeline order. */
  stageNames: readonly string[];
}

export interface MatchupLabels {
  insight: string;
  ratio: string;
  similar: string;
  sameFlower: string;
}

/** The sentence under the pickers, e.g. "When Sunflower is in full bloom, … Cherry blossom takes about 68 times as long…". */
export function describeMatchup(a: MatchupSide, b: MatchupSide, labels: MatchupLabels, lang: Lang): string {
  if (a.id === b.id) return labels.sameFlower;
  const m = matchup(a, b);
  const [fast, slow] = m.fast === 'a' ? [a, b] : [b, a];
  const stage = slow.stageNames[positionAt(slow.track.timeline, m.otherProgress).index] ?? '';
  const insight = fmt(labels.insight, { fast: fast.name, slow: slow.name, when: formatDays(m.day, lang), stage });
  if (m.ratio < 1.2) return `${insight} ${fmt(labels.similar, { a: a.name, b: b.name })}`;
  const n = m.ratio >= 3 ? String(Math.round(m.ratio)) : new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(m.ratio);
  return `${insight} ${fmt(labels.ratio, { slow: slow.name, fast: fast.name, n })}`;
}
