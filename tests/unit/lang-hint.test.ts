// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { LANG_HINT_KEY, shouldSuggestVietnamese } from '../../src/lib/lang-hint';
import { browserEnv, initLangHint } from '../../src/scripts/lang-hint';

describe('shouldSuggestVietnamese', () => {
  it('suggests Vietnamese to Vietnamese-language browsers', () => {
    expect(shouldSuggestVietnamese({ languages: ['vi-VN', 'en'] })).toBe(true);
    expect(shouldSuggestVietnamese({ languages: ['en-US', 'vi'] })).toBe(true);
    expect(shouldSuggestVietnamese({ languages: ['VI'] })).toBe(true);
  });

  it('also to phones in Viet Nam that are set to English', () => {
    expect(shouldSuggestVietnamese({ languages: ['en-US'], timeZone: 'Asia/Ho_Chi_Minh' })).toBe(true);
    expect(shouldSuggestVietnamese({ languages: ['en-US'], timeZone: 'Asia/Saigon' })).toBe(true);
  });

  it('not to everyone else', () => {
    expect(shouldSuggestVietnamese({ languages: ['en-GB'], timeZone: 'Europe/London' })).toBe(false);
    expect(shouldSuggestVietnamese({ languages: [] })).toBe(false);
    expect(shouldSuggestVietnamese({ languages: [''] })).toBe(false);
  });

  it('respects a closed banner and an explicit choice of English', () => {
    expect(shouldSuggestVietnamese({ languages: ['vi-VN'], dismissed: true })).toBe(false);
    expect(shouldSuggestVietnamese({ languages: ['vi-VN'], stored: 'en' })).toBe(false);
    expect(shouldSuggestVietnamese({ languages: ['vi-VN'], stored: 'vi' })).toBe(true);
  });
});

describe('language suggestion banner', () => {
  const html = `<aside data-lang-hint hidden><p>Trang này có bản tiếng Việt</p>
    <a href="/vi/" data-lang-switch="vi">Đọc bằng tiếng Việt</a><button type="button" data-lang-hint-close>x</button></aside>`;
  const box = () => document.querySelector<HTMLElement>('[data-lang-hint]')!;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = html;
  });

  it('appears for a Vietnamese reader and stays closed once closed', () => {
    initLangHint(document, () => ({ languages: ['vi-VN'] }));
    expect(box().hidden).toBe(false);
    document.querySelector<HTMLButtonElement>('[data-lang-hint-close]')!.click();
    expect(box().hidden).toBe(true);
    expect(localStorage.getItem(LANG_HINT_KEY)).toBe('off');

    document.body.innerHTML = html;
    initLangHint(); // the real browser environment now reads the stored choice
    expect(box().hidden).toBe(true);
  });

  it('stays hidden for other readers, and does nothing on pages without it', () => {
    initLangHint(document, () => ({ languages: ['en-US'], timeZone: 'America/New_York' }));
    expect(box().hidden).toBe(true);
    document.body.innerHTML = '';
    expect(() => initLangHint(document, () => ({ languages: ['vi'] }))).not.toThrow();
  });

  it('reads the browser: languages, time zone and stored choices', () => {
    localStorage.setItem('bloomora-lang', 'en');
    const env = browserEnv();
    expect(env.languages.length).toBeGreaterThan(0);
    expect(env.stored).toBe('en');
    expect(env.dismissed).toBe(false);
    expect(typeof env.timeZone).toBe('string');
  });
});
