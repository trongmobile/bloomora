import { LANG_STORAGE_KEY } from '../config/site';
import { LANG_HINT_KEY, shouldSuggestVietnamese, type LangHintEnv } from '../lib/lang-hint';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private mode): behave as a first visit
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the banner just comes back next time */
  }
}

/** What the browser says about the visitor; injectable for tests. */
export function browserEnv(): LangHintEnv {
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timeZone = undefined;
  }
  return {
    languages: navigator.languages?.length ? navigator.languages : [navigator.language ?? ''],
    timeZone,
    stored: read(LANG_STORAGE_KEY),
    dismissed: read(LANG_HINT_KEY) === 'off',
  };
}

/** Shows the "this page is in Vietnamese too" banner on English pages, once, until closed. */
export function initLangHint(root: ParentNode = document, env: () => LangHintEnv = browserEnv): void {
  const box = root.querySelector<HTMLElement>('[data-lang-hint]');
  if (!box || !shouldSuggestVietnamese(env())) return;
  box.hidden = false;
  box.querySelector('[data-lang-hint-close]')?.addEventListener('click', () => {
    write(LANG_HINT_KEY, 'off');
    box.hidden = true;
  });
}
