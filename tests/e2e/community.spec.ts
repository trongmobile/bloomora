import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { COMMUNITY_URL, CORS, url } from './helpers';

/**
 * Anonymous votes (docs/COMMUNITY.md). The database is played by the test itself, keeping answers
 * per voter like the real functions (tested against the real SQL in tests/unit/community-sql.test.ts),
 * so no test ever writes to the project the site was built with.
 */
interface Call {
  fn: string;
  body: Record<string, string | null>;
  /** The publishable key header, which every call must carry. */
  apikey?: string;
}

async function fakeDatabase(page: Page, initial: Record<string, string[]> = {}) {
  const rows = new Map<string, Map<string, string>>();
  for (const [target, answers] of Object.entries(initial)) rows.set(target, new Map(answers.map((a, i) => [`seed-${i}`, a])));
  const calls: Call[] = [];
  const state = { failVotes: false, down: false };
  await page.route(`${COMMUNITY_URL}/rest/v1/rpc/*`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (state.down) return route.abort('connectionrefused');
    const fn = new URL(req.url()).pathname.split('/').pop()!;
    const body = req.postDataJSON() as Call['body'];
    calls.push({ fn, body, apikey: req.headers().apikey });
    if (fn === 'cast_vote' && state.failVotes) return route.fulfill({ status: 503, headers: CORS, body: '{}' });
    const target = body.p_target!;
    const votes = rows.get(target) ?? new Map<string, string>();
    rows.set(target, votes);
    if (fn === 'cast_vote') {
      if (body.p_choice) votes.set(body.p_voter!, body.p_choice);
      else votes.delete(body.p_voter!);
    }
    const counts: Record<string, number> = {};
    for (const c of votes.values()) counts[c] = (counts[c] ?? 0) + 1;
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(counts) });
  });
  return { calls, state };
}

test.describe('community votes', () => {
  test.skip(!COMMUNITY_URL, 'built without PUBLIC_SUPABASE_URL: covered by the "switched off" test below');

  test('a species poll loads only when reached, then records, changes and takes back an answer', async ({ page }) => {
    const db = await fakeDatabase(page, { 'flower:lotus': ['grown', 'grown', 'trying'] });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url('/en/flowers/lotus/'));
    await page.waitForLoadState('networkidle');
    const poll = page.locator('[data-poll]');
    const panel = poll.locator('[data-poll-panel]');
    // Far down the page: nothing asked yet.
    expect(db.calls).toEqual([]);
    await expect(panel).toBeHidden();

    await poll.scrollIntoViewIfNeeded();
    await expect(panel).toBeVisible();
    await expect(poll.locator('[data-poll-counts]')).toHaveText('2 people have grown it to bloom · 1 person wants to try');
    expect(db.calls).toMatchObject([{ fn: 'vote_counts', body: { p_target: 'flower:lotus' } }]);
    expect(db.calls[0]!.apikey).toBe(process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim());

    const grown = page.getByRole('button', { name: 'Yes, and it bloomed' });
    const trying = page.getByRole('button', { name: 'Not yet, but I’d like to' });
    await trying.click();
    await expect(trying).toHaveAttribute('aria-pressed', 'true');
    await expect(poll.locator('[data-poll-counts]')).toHaveText('2 people have grown it to bloom · 2 people want to try');
    await expect(poll.getByRole('status')).toContainText('Thanks!');
    const voter = db.calls.at(-1)!.body.p_voter;
    expect(voter).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    await grown.click();
    await expect(grown).toHaveAttribute('aria-pressed', 'true');
    await expect(trying).toHaveAttribute('aria-pressed', 'false');
    await expect(poll.locator('[data-poll-counts]')).toHaveText('3 people have grown it to bloom · 1 person wants to try');

    // The Vietnamese page asks the same question and remembers the same answer.
    await page.goto(url('/vi/flowers/hoa-sen/'));
    await page.locator('[data-poll]').scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Rồi, và đã thấy nở' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-poll-counts]')).toHaveText('3 người đã trồng và thấy nở · 1 người muốn thử');

    await page.getByRole('button', { name: 'Rồi, và đã thấy nở' }).click();
    await expect(page.getByRole('button', { name: 'Rồi, và đã thấy nở' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-poll-counts]')).toHaveText('2 người đã trồng và thấy nở · 1 người muốn thử');
    expect(db.calls.at(-1)).toMatchObject({ fn: 'cast_vote', body: { p_target: 'flower:lotus', p_voter: voter, p_choice: null } });
    expect(new Set(db.calls.filter((c) => c.fn === 'cast_vote').map((c) => c.body.p_voter))).toEqual(new Set([voter]));
    expect(errors).toEqual([]);
  });

  test('a guide has a heart that undoes itself when the vote fails', async ({ page }) => {
    const db = await fakeDatabase(page, { 'article:life-cycle': ['helpful'] });
    await page.goto(url('/en/learn/flower-life-cycle/'));
    const poll = page.locator('[data-poll]');
    await poll.scrollIntoViewIfNeeded();
    await expect(poll.locator('[data-poll-counts]')).toHaveText('1 reader found this useful');
    const heart = page.getByRole('button', { name: 'Useful' });

    db.state.failVotes = true;
    await heart.click();
    await expect(poll.getByRole('status')).toHaveText('That didn’t go through. Please try again in a few minutes.');
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await expect(poll.locator('[data-poll-counts]')).toHaveText('1 reader found this useful');

    db.state.failVotes = false;
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await expect(poll.locator('[data-poll-counts]')).toHaveText('2 readers found this useful');
  });

  test('a database that is down leaves no trace on the page', async ({ page }) => {
    const db = await fakeDatabase(page);
    db.state.down = true;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url('/en/flowers/sunflower/'));
    const poll = page.locator('[data-poll]');
    await poll.scrollIntoViewIfNeeded();
    await expect(poll).toHaveAttribute('data-poll-state', 'unavailable');
    await expect(poll.locator('[data-poll-panel]')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('passes axe after voting, and the about page explains what is stored', async ({ page }) => {
    await fakeDatabase(page, { 'flower:sunflower': ['grown'] });
    await page.goto(url('/vi/flowers/hoa-huong-duong/'));
    const poll = page.locator('[data-poll]');
    await poll.scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Chưa, mình muốn thử' }).click();
    await expect(poll.getByRole('status')).not.toBeEmpty();
    const results = await new AxeBuilder({ page }).include('[data-poll]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);

    await poll.getByRole('link', { name: 'Dữ liệu được lưu thế nào?' }).click();
    await expect(page).toHaveURL(/\/vi\/about\/#community$/);
    await expect(page.locator('#community')).toContainText('localStorage');
  });
});

test('community votes are switched off without a Supabase project', async ({ page }) => {
  test.skip(!!COMMUNITY_URL, 'built with PUBLIC_SUPABASE_URL');
  const external: string[] = [];
  page.on('request', (r) => {
    if (/supabase|\/rest\/v1\//.test(r.url())) external.push(r.url());
  });
  for (const path of ['/en/flowers/lotus/', '/vi/learn/vong-doi-cua-hoa/', '/en/about/']) {
    await page.goto(url(path));
    await expect(page.locator('[data-poll]')).toHaveCount(0);
    await expect(page.locator('#community')).toHaveCount(0);
  }
  expect(external).toEqual([]);
});
