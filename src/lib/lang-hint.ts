/**
 * When to offer the Vietnamese version to someone reading an English page. The gateway at "/"
 * already sends visitors by browser language, but people who arrive straight on an /en/ page
 * (from search or a shared link) never pass through it.
 */

/** localStorage key that remembers "don't suggest again". */
export const LANG_HINT_KEY = 'bloomora-lang-hint';

/** Time zones of Viet Nam. Many phones there are set to English, so the language alone misses them. */
export const VN_TIME_ZONES: readonly string[] = ['Asia/Ho_Chi_Minh', 'Asia/Saigon'];

export interface LangHintEnv {
  /** navigator.languages (or [navigator.language]). */
  languages: readonly string[];
  /** Intl time zone, e.g. "Asia/Ho_Chi_Minh". */
  timeZone?: string;
  /** Language the visitor picked earlier with a language link, if any. */
  stored?: string | null;
  /** The visitor closed the suggestion before. */
  dismissed?: boolean;
}

export function shouldSuggestVietnamese(env: LangHintEnv): boolean {
  if (env.dismissed) return false;
  // They chose English with a language link: respect it.
  if (env.stored === 'en') return false;
  if (env.languages.some((l) => l.toLowerCase().startsWith('vi'))) return true;
  return !!env.timeZone && VN_TIME_ZONES.includes(env.timeZone);
}
