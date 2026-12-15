/**
 * Anonymous votes stored in Supabase (docs/COMMUNITY.md, supabase/migrations/*_community_votes.sql).
 * Pure helpers: talking to the two database functions over PostgREST with plain fetch (no
 * supabase-js, which would add tens of kilobytes for two POST requests), and counting.
 */

export type VoteKind = 'flower' | 'article';

/** Answers each kind of question accepts; the database checks the same list. */
export const VOTE_CHOICES = {
  flower: ['grown', 'trying'],
  article: ['helpful'],
} as const satisfies Record<VoteKind, readonly string[]>;

export type VoteChoice = (typeof VOTE_CHOICES)[VoteKind][number];

/** Answer counts of one question, e.g. { grown: 12, trying: 3 }. Missing answers count 0. */
export type VoteCounts = Partial<Record<string, number>>;

export interface VoteEndpoint {
  url: string;
  key: string;
}

/** Same rule as the votes_target_format check in the database. */
const TARGET = /^(flower|article):[a-z0-9]+(-[a-z0-9]+)*$/;

/** The question id: one per species or guide, shared by its vi and en pages. */
export function voteTarget(kind: VoteKind, id: string): string {
  const target = `${kind}:${id}`;
  if (!isVoteTarget(target)) throw new Error(`Not a valid vote target: ${target}`);
  return target;
}

export function isVoteTarget(value: string): boolean {
  return value.length <= 80 && TARGET.test(value);
}

export function isVoteChoice(kind: VoteKind, value: unknown): value is VoteChoice {
  return typeof value === 'string' && (VOTE_CHOICES[kind] as readonly string[]).includes(value);
}

/**
 * The fetch call for a database function. A publishable key goes in the `apikey` header only;
 * a legacy anon key is a JWT and is also sent as the bearer token, as Supabase expects.
 */
export function rpcRequest(ep: VoteEndpoint, fn: 'vote_counts' | 'cast_vote', args: Record<string, unknown>): { url: string; init: RequestInit } {
  const headers: Record<string, string> = {
    apikey: ep.key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (ep.key.startsWith('eyJ')) headers.Authorization = `Bearer ${ep.key}`;
  return {
    url: `${ep.url}/rest/v1/rpc/${fn}`,
    init: { method: 'POST', headers, body: JSON.stringify(args), credentials: 'omit', cache: 'no-store' },
  };
}

/** Keeps only whole, non-negative counts; anything else from the network is ignored. */
export function parseCounts(json: unknown): VoteCounts {
  const out: VoteCounts = {};
  if (!json || typeof json !== 'object' || Array.isArray(json)) return out;
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
    if (Number.isSafeInteger(n) && n >= 0) out[k] = n;
  }
  return out;
}

export class VoteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'VoteError';
  }
}

async function call(
  ep: VoteEndpoint,
  fn: 'vote_counts' | 'cast_vote',
  args: Record<string, unknown>,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<VoteCounts> {
  const { url, init } = rpcRequest(ep, fn, args);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new VoteError(`${fn} failed with HTTP ${res.status}`, res.status);
    return parseCounts(await res.json());
  } catch (err) {
    if (err instanceof VoteError) throw err;
    throw new VoteError(`${fn} failed: ${err instanceof Error ? err.message : String(err)}`, 0);
  } finally {
    clearTimeout(timer);
  }
}

export function fetchVoteCounts(ep: VoteEndpoint, target: string, fetchImpl: typeof fetch = fetch, timeoutMs = 8000): Promise<VoteCounts> {
  return call(ep, 'vote_counts', { p_target: target }, fetchImpl, timeoutMs);
}

/** Records (or with `choice` null, takes back) this browser's answer; resolves to the new counts. */
export function castVote(
  ep: VoteEndpoint,
  target: string,
  voter: string,
  choice: VoteChoice | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<VoteCounts> {
  return call(ep, 'cast_vote', { p_target: target, p_voter: voter, p_choice: choice }, fetchImpl, timeoutMs);
}

/** Counts as they will be once a vote moves from `from` to `to`, shown before the server answers. */
export function applyVote(counts: VoteCounts, from: string | null, to: string | null): VoteCounts {
  const next = { ...counts };
  if (from === to) return next;
  if (from) next[from] = Math.max(0, (next[from] ?? 0) - 1);
  if (to) next[to] = (next[to] ?? 0) + 1;
  return next;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isVoterId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** A random version-4 UUID; randomUUID needs a secure context, getRandomValues does not. */
export function newVoterId(c: Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>> = crypto): string {
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
