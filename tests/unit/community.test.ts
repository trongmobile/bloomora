// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { communityConfig, isSecretKey, jwtRole, resolveCommunityConfig } from '../../src/config/community';
import {
  applyVote,
  castVote,
  fetchVoteCounts,
  isVoterId,
  newVoterId,
  parseCounts,
  rpcRequest,
  VoteError,
  voteTarget,
} from '../../src/lib/community';
import { initPolls, VOTER_KEY, VOTES_KEY } from '../../src/scripts/community';
import { getDict } from '../../src/i18n';

const jwt = (payload: object) => ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'c2lnbmF0dXJl'].join('.');
const URL_OK = 'https://abcdefgh.supabase.co';
const PUBLISHABLE = 'sb_publishable_AbC123-xyz_789';

describe('community config', () => {
  it('is off until both values are set', () => {
    expect(resolveCommunityConfig({})).toMatchObject({ enabled: false, reason: 'not-configured' });
    expect(resolveCommunityConfig({ PUBLIC_SUPABASE_URL: URL_OK })).toMatchObject({ enabled: false, reason: 'incomplete' });
    expect(resolveCommunityConfig({ PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE })).toMatchObject({ enabled: false, reason: 'incomplete' });
  });

  it('accepts a publishable key or a legacy anon key', () => {
    expect(resolveCommunityConfig({ PUBLIC_SUPABASE_URL: `${URL_OK}/`, PUBLIC_SUPABASE_PUBLISHABLE_KEY: ` ${PUBLISHABLE} ` })).toEqual({
      enabled: true,
      url: URL_OK,
      key: PUBLISHABLE,
    });
    const anon = jwt({ iss: 'supabase', role: 'anon' });
    expect(resolveCommunityConfig({ PUBLIC_SUPABASE_URL: URL_OK, PUBLIC_SUPABASE_PUBLISHABLE_KEY: anon })).toMatchObject({ enabled: true, key: anon });
    expect(jwtRole(anon)).toBe('anon');
  });

  it('refuses secret keys, even when the URL is missing', () => {
    const service = jwt({ iss: 'supabase', role: 'service_role' });
    expect(isSecretKey(service)).toBe(true);
    expect(isSecretKey('sb_secret_abcdefgh123')).toBe(true);
    expect(isSecretKey(PUBLISHABLE)).toBe(false);
    expect(resolveCommunityConfig({ PUBLIC_SUPABASE_PUBLISHABLE_KEY: service })).toMatchObject({ enabled: false, reason: 'secret-key', key: null });
    expect(resolveCommunityConfig({ PUBLIC_SUPABASE_URL: URL_OK, PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abcdefgh123' })).toMatchObject({
      reason: 'secret-key',
    });
    expect(() => communityConfig({ PUBLIC_SUPABASE_URL: URL_OK, PUBLIC_SUPABASE_PUBLISHABLE_KEY: service })).toThrow(/secret/);
    expect(communityConfig({})).toMatchObject({ enabled: false });
  });

  it('rejects addresses and keys that cannot work', () => {
    const check = (url: string, key = PUBLISHABLE) => resolveCommunityConfig({ PUBLIC_SUPABASE_URL: url, PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }).reason;
    expect(check('http://abcdefgh.supabase.co')).toBe('invalid-url');
    expect(check('abcdefgh.supabase.co')).toBe('invalid-url');
    expect(check(`${URL_OK}?x=1`)).toBe('invalid-url');
    expect(check('http://127.0.0.1:54321')).toBeUndefined();
    expect(check(URL_OK, 'not-a-key')).toBe('invalid-key');
    expect(check(URL_OK, 'eyJhbGciOiJIUzI1NiJ9.bm90IGpzb24.sig')).toBe('invalid-key');
  });
});

describe('community helpers', () => {
  const ep = { url: URL_OK, key: PUBLISHABLE };

  it('names questions the way the database expects', () => {
    expect(voteTarget('flower', 'cherry-blossom')).toBe('flower:cherry-blossom');
    expect(voteTarget('article', 'life-cycle')).toBe('article:life-cycle');
    expect(() => voteTarget('flower', 'Hoa Sen')).toThrow();
  });

  it('builds the PostgREST call without cookies, with a bearer token only for JWT keys', () => {
    const { url, init } = rpcRequest(ep, 'cast_vote', { p_target: 'flower:lotus' });
    expect(url).toBe(`${URL_OK}/rest/v1/rpc/cast_vote`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', body: '{"p_target":"flower:lotus"}' });
    expect(init.headers).toEqual({ apikey: PUBLISHABLE, 'Content-Type': 'application/json', Accept: 'application/json' });
    const anon = jwt({ role: 'anon' });
    expect(rpcRequest({ url: URL_OK, key: anon }, 'vote_counts', {}).init.headers).toMatchObject({ apikey: anon, Authorization: `Bearer ${anon}` });
  });

  it('keeps only sane counts from the network', () => {
    expect(parseCounts({ grown: 3, trying: '2', bad: -1, odd: 1.5, nope: 'x' })).toEqual({ grown: 3, trying: 2 });
    expect(parseCounts(null)).toEqual({});
    expect(parseCounts([1, 2])).toEqual({});
  });

  it('moves one vote at a time', () => {
    expect(applyVote({}, null, 'grown')).toEqual({ grown: 1 });
    expect(applyVote({ grown: 1 }, 'grown', 'trying')).toEqual({ grown: 0, trying: 1 });
    expect(applyVote({ grown: 2 }, 'grown', null)).toEqual({ grown: 1 });
    expect(applyVote({}, 'grown', null)).toEqual({ grown: 0 });
    expect(applyVote({ grown: 2 }, 'grown', 'grown')).toEqual({ grown: 2 });
  });

  it('makes random version-4 voter ids, with or without randomUUID', () => {
    expect(isVoterId(newVoterId())).toBe(true);
    // Only getRandomValues, as in a page served over plain http.
    const fallback = newVoterId({ getRandomValues: crypto.getRandomValues.bind(crypto) });
    expect(isVoterId(fallback)).toBe(true);
    expect(isVoterId('not-an-id')).toBe(false);
  });

  it('reports HTTP, network and timeout failures as VoteError', async () => {
    const ok = vi.fn(async () => new Response('{"grown":4}', { status: 200 }));
    expect(await fetchVoteCounts(ep, 'flower:lotus', ok)).toEqual({ grown: 4 });
    expect(JSON.parse((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ p_target: 'flower:lotus' });

    const busy = async () => new Response('{}', { status: 429 });
    await expect(castVote(ep, 'flower:lotus', newVoterId(), 'grown', busy)).rejects.toMatchObject({ name: 'VoteError', status: 429 });

    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(fetchVoteCounts(ep, 'flower:lotus', offline)).rejects.toBeInstanceOf(VoteError);

    const hang = (_: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    await expect(fetchVoteCounts(ep, 'flower:lotus', hang as typeof fetch, 10)).rejects.toMatchObject({ status: 0 });
  });
});

/** A stand-in for the two database functions, keeping answers per voter like the real table. */
function fakeServer(initial: Record<string, Record<string, string>> = {}) {
  const rows = new Map<string, Map<string, string>>(Object.entries(initial).map(([t, v]) => [t, new Map(Object.entries(v))]));
  const counts = (target: string) => {
    const out: Record<string, number> = {};
    for (const c of rows.get(target)?.values() ?? []) out[c] = (out[c] ?? 0) + 1;
    return out;
  };
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let failNext = false;
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const fn = String(url).split('/rpc/')[1]!;
    const body = JSON.parse(String(init?.body)) as Record<string, string | null>;
    calls.push({ fn, body });
    if (failNext) {
      failNext = false;
      return new Response('{}', { status: 500 });
    }
    const target = body.p_target!;
    if (fn === 'cast_vote') {
      const votes = rows.get(target) ?? new Map<string, string>();
      rows.set(target, votes);
      if (body.p_choice) votes.set(body.p_voter!, body.p_choice);
      else votes.delete(body.p_voter!);
    }
    return new Response(JSON.stringify(counts(target)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls, failOnce: () => (failNext = true) };
}

function mount(kind: 'flower' | 'article', lang: 'vi' | 'en' = 'vi', target = kind === 'flower' ? 'flower:sunflower' : 'article:life-cycle') {
  const c = getDict(lang).community;
  const choices = kind === 'flower' ? ['grown', 'trying'] : ['helpful'];
  const config = {
    url: URL_OK,
    key: PUBLISHABLE,
    lang,
    counts: Object.fromEntries(choices.map((ch) => [ch, c.counts[ch as 'grown']])),
    empty: kind === 'flower' ? c.emptyFlower : c.emptyArticle,
    thanks: c.thanks,
    removed: c.removed,
    failed: c.failed,
  };
  document.body.innerHTML = `
    <div data-poll data-target="${target}" data-kind="${kind}" data-config='${JSON.stringify(config).replace(/'/g, '&#39;')}'>
      <section data-poll-panel hidden>
        <h2 id="t">?</h2>
        <div role="group" aria-labelledby="t">
          ${choices.map((ch) => `<button type="button" data-choice="${ch}" aria-pressed="false">${ch}</button>`).join('')}
        </div>
        <p data-poll-counts></p>
        <p data-poll-status role="status"></p>
      </section>
    </div>`;
  const slot = document.querySelector<HTMLElement>('[data-poll]')!;
  return {
    slot,
    panel: slot.querySelector<HTMLElement>('[data-poll-panel]')!,
    counts: () => slot.querySelector('[data-poll-counts]')!.textContent,
    status: () => slot.querySelector('[data-poll-status]')!.textContent,
    button: (ch: string) => slot.querySelector<HTMLButtonElement>(`[data-choice="${ch}"]`)!,
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const near = (_el: Element, load: () => void) => load();

describe('community poll script', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('waits until the poll is near before asking the database', async () => {
    const server = fakeServer();
    const ui = mount('flower');
    let load: (() => void) | undefined;
    initPolls(document, { fetch: server.fetch, storage: localStorage, whenNear: (_el, l) => (load = l) });
    await settle();
    expect(server.calls).toEqual([]);
    expect(ui.panel.hidden).toBe(true);
    load!();
    await settle();
    expect(server.calls).toEqual([{ fn: 'vote_counts', body: { p_target: 'flower:sunflower' } }]);
    expect(ui.panel.hidden).toBe(false);
    expect(ui.slot.dataset.pollState).toBe('ready');
    expect(ui.counts()).toBe(getDict('vi').community.emptyFlower);
    // Looking is not voting: no voter id until the first answer.
    expect(localStorage.getItem(VOTER_KEY)).toBeNull();
  });

  it('shows the counts in words, with plurals in English', async () => {
    const server = fakeServer({ 'flower:sunflower': { a: 'grown', b: 'grown', c: 'trying' } });
    const ui = mount('flower', 'en');
    initPolls(document, { fetch: server.fetch, storage: localStorage, whenNear: near });
    await settle();
    expect(ui.counts()).toBe('2 people have grown it to bloom · 1 person wants to try');
  });

  it('records an answer, then switches it, then takes it back', async () => {
    const server = fakeServer({ 'flower:sunflower': { a: 'grown' } });
    const ui = mount('flower');
    initPolls(document, { fetch: server.fetch, storage: localStorage, whenNear: near });
    await settle();

    ui.button('trying').click();
    // Shown at once, before the database answers.
    expect(ui.button('trying').getAttribute('aria-pressed')).toBe('true');
    expect(ui.counts()).toBe('1 người đã trồng và thấy nở · 1 người muốn thử');
    await settle();
    const voter = localStorage.getItem(VOTER_KEY);
    expect(isVoterId(voter)).toBe(true);
    expect(server.calls.at(-1)).toEqual({ fn: 'cast_vote', body: { p_target: 'flower:sunflower', p_voter: voter, p_choice: 'trying' } });
    expect(JSON.parse(localStorage.getItem(VOTES_KEY)!)).toEqual({ 'flower:sunflower': 'trying' });
    expect(ui.status()).toBe(getDict('vi').community.thanks);

    ui.button('grown').click();
    await settle();
    expect(ui.button('grown').getAttribute('aria-pressed')).toBe('true');
    expect(ui.button('trying').getAttribute('aria-pressed')).toBe('false');
    expect(ui.counts()).toBe('2 người đã trồng và thấy nở');

    ui.button('grown').click();
    await settle();
    expect(server.calls.at(-1)?.body).toMatchObject({ p_voter: voter, p_choice: null });
    expect(ui.button('grown').getAttribute('aria-pressed')).toBe('false');
    expect(ui.counts()).toBe('1 người đã trồng và thấy nở');
    expect(ui.status()).toBe(getDict('vi').community.removed);
    expect(JSON.parse(localStorage.getItem(VOTES_KEY)!)).toEqual({});
    // Same browser, same id.
    expect(localStorage.getItem(VOTER_KEY)).toBe(voter);
  });

  it('puts everything back when the vote does not go through', async () => {
    const server = fakeServer({ 'article:life-cycle': { a: 'helpful' } });
    const ui = mount('article');
    initPolls(document, { fetch: server.fetch, storage: localStorage, whenNear: near });
    await settle();
    expect(ui.counts()).toBe('1 người thấy bài này có ích');
    server.failOnce();
    ui.button('helpful').click();
    expect(ui.counts()).toBe('2 người thấy bài này có ích');
    await settle();
    expect(ui.counts()).toBe('1 người thấy bài này có ích');
    expect(ui.button('helpful').getAttribute('aria-pressed')).toBe('false');
    expect(ui.status()).toBe(getDict('vi').community.failed);
    expect(localStorage.getItem(VOTES_KEY)).toBeNull();
  });

  it('remembers this browser’s answer, unless the database no longer has it', async () => {
    localStorage.setItem(VOTES_KEY, JSON.stringify({ 'flower:sunflower': 'grown', 'article:life-cycle': 'helpful' }));
    let ui = mount('flower');
    initPolls(document, { fetch: fakeServer({ 'flower:sunflower': { me: 'grown' } }).fetch, storage: localStorage, whenNear: near });
    await settle();
    expect(ui.button('grown').getAttribute('aria-pressed')).toBe('true');

    ui = mount('article');
    initPolls(document, { fetch: fakeServer().fetch, storage: localStorage, whenNear: near });
    await settle();
    expect(ui.button('helpful').getAttribute('aria-pressed')).toBe('false');
    expect(JSON.parse(localStorage.getItem(VOTES_KEY)!)).toEqual({ 'flower:sunflower': 'grown' });
  });

  it('stays hidden when the database cannot be reached', async () => {
    const ui = mount('flower');
    const down = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    initPolls(document, { fetch: down, storage: localStorage, whenNear: near });
    await settle();
    expect(ui.panel.hidden).toBe(true);
    expect(ui.slot.dataset.pollState).toBe('unavailable');
  });

  it('still lets people vote without storage', async () => {
    const server = fakeServer();
    const ui = mount('flower');
    initPolls(document, { fetch: server.fetch, storage: null, whenNear: near });
    await settle();
    ui.button('grown').click();
    await settle();
    expect(isVoterId(server.calls.at(-1)?.body.p_voter)).toBe(true);
    expect(ui.counts()).toBe('1 người đã trồng và thấy nở');
  });

  it('ignores clicks while a vote is on its way', async () => {
    const server = fakeServer();
    const ui = mount('flower');
    initPolls(document, { fetch: server.fetch, storage: localStorage, whenNear: near });
    await settle();
    ui.button('grown').click();
    ui.button('trying').click();
    await settle();
    expect(server.calls.filter((c) => c.fn === 'cast_vote')).toHaveLength(1);
    expect(ui.button('grown').getAttribute('aria-pressed')).toBe('true');
  });
});
