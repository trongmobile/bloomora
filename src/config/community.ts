/**
 * CommunityConfig: the Supabase project behind the anonymous votes (docs/COMMUNITY.md).
 *
 * Both values end up in the public HTML, which is fine for a publishable (or legacy "anon") key:
 * that key can only call what the database grants to `anon`. A secret or service_role key would
 * hand out full access, so it is refused and the build stops.
 */

export interface CommunityConfig {
  enabled: boolean;
  /** Project URL without a trailing slash, e.g. https://abcd.supabase.co */
  url: string | null;
  key: string | null;
  reason?: 'not-configured' | 'incomplete' | 'invalid-url' | 'invalid-key' | 'secret-key';
}

export interface CommunityEnv {
  PUBLIC_SUPABASE_URL?: string;
  PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
}

const PUBLISHABLE = /^sb_publishable_[A-Za-z0-9_-]{8,}$/;
const JWT = /^eyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/;

function base64UrlDecode(part: string): string {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  return atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}

/** Role claim of a legacy Supabase JWT key, or null when the key is not a readable JWT. */
export function jwtRole(key: string): string | null {
  const payload = JWT.exec(key)?.[1];
  if (!payload) return null;
  try {
    const role = (JSON.parse(base64UrlDecode(payload)) as { role?: unknown }).role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/** True for keys that must never reach a browser. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const role = jwtRole(key);
  return role !== null && role !== 'anon';
}

function normalizeUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
  if (u.search || u.hash || u.username || u.password) return null;
  return `${u.origin}${u.pathname}`.replace(/\/+$/, '');
}

export function resolveCommunityConfig(env: CommunityEnv): CommunityConfig {
  const rawUrl = (env.PUBLIC_SUPABASE_URL ?? '').trim();
  const key = (env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const off = { enabled: false, url: null, key: null } as const;
  if (!rawUrl && !key) return { ...off, reason: 'not-configured' };
  // Checked first, so a secret key stops the build even when the URL is missing or wrong.
  if (key && isSecretKey(key)) return { ...off, reason: 'secret-key' };
  if (!rawUrl || !key) return { ...off, reason: 'incomplete' };
  const url = normalizeUrl(rawUrl);
  if (!url) return { ...off, reason: 'invalid-url' };
  if (!PUBLISHABLE.test(key) && jwtRole(key) !== 'anon') return { ...off, reason: 'invalid-key' };
  return { enabled: true, url, key };
}

/** The config for this build; throws on a secret key so it can never be published. */
export function communityConfig(env: CommunityEnv = import.meta.env): CommunityConfig {
  const cfg = resolveCommunityConfig(env);
  if (cfg.reason === 'secret-key') {
    throw new Error(
      'PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a secret (service_role or sb_secret_) key. It would be published in every page. ' +
        'Use the publishable key (sb_publishable_…) or the legacy anon key, and rotate the secret key if it was ever deployed.',
    );
  }
  return cfg;
}
