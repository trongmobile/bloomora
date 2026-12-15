/**
 * "Today's flower" on the home page. The pick depends only on the calendar date, so everyone
 * sees the same flower on the same day, it changes at the visitor's own midnight, and it keeps
 * changing without a rebuild. Every species takes its turn before any comes back, and each
 * time a species comes back it brings its next fun fact.
 */
import type { Iso } from './planner';

/** 32-bit FNV-1a: a cheap, stable hash, used only to shuffle the order of turns. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Whole days from 1970-01-01 to a calendar date. */
export function dayNumber(iso: Iso): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** The order species take turns in: shuffled, so flowers next to each other in the data are not on consecutive days. */
export function dailyOrder(ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => hash(a) - hash(b) || (a < b ? -1 : a > b ? 1 : 0));
}

export interface DailyCandidate {
  id: string;
  /** How many fun facts the species has. */
  facts: number;
}

export interface DailyPick {
  id: string;
  /** Index into the species' facts. */
  fact: number;
}

export function dailyPick(iso: Iso, candidates: readonly DailyCandidate[]): DailyPick {
  if (candidates.length === 0) throw new Error('No flowers to pick from.');
  const order = dailyOrder(candidates.map((c) => c.id));
  const day = dayNumber(iso);
  const id = order[mod(day, order.length)]!;
  const round = Math.floor(day / order.length);
  const facts = candidates.find((c) => c.id === id)!.facts;
  return { id, fact: facts > 0 ? mod(round, facts) : 0 };
}
