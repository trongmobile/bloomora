import { expect, type Page } from '@playwright/test';
import { normalizeBase } from '../../src/lib/url';

/** Base path the site was built with (BASE_PATH), e.g. "/" or "/bloomora/". */
export const BASE = normalizeBase(process.env.BASE_PATH);
/** Prefixes a site-relative path ("/vi/flowers/") with the base path. */
export const url = (path: string): string => `${BASE}${path.replace(/^\//, '')}`;

/** Set when the site under test was built with a GoatCounter code. */
export const ANALYTICS_CODE = process.env.PUBLIC_GOATCOUNTER_CODE?.trim() || '';

/** Supabase project URL the site under test was built with (community votes), without a trailing slash. */
export const COMMUNITY_URL = (process.env.PUBLIC_SUPABASE_URL?.trim() || '').replace(/\/+$/, '');

/** Headers a cross-origin answer from the fake database needs to reach the page. */
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, accept',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Resolves once the React player has hydrated and the live illustration replaced the poster. */
export async function waitForPlayer(page: Page) {
  const player = page.locator('[data-player]').first();
  await expect(player).toHaveAttribute('data-hydrated', 'true');
  return player;
}

/**
 * Collects console errors and uncaught exceptions so a test can assert there were none.
 * The third-party GoatCounter script and the community-vote database are stubbed so a sandbox
 * without internet access does not produce "failed to load resource" noise that has nothing to do
 * with the site.
 */
export async function trackErrors(page: Page): Promise<string[]> {
  await page.route('**/gc.zgo.at/**', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  // Community votes: never reach the real database from a test, and no answers is a fine answer.
  await page.route('**/rest/v1/rpc/**', (route) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: '{}' }));
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}
