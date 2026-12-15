// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { FLOWERS, getFlower } from '../../src/data';
import { getDict } from '../../src/i18n';
import {
  SUGGESTED_PAIRS,
  bloomDay,
  compareQuery,
  contrastFor,
  dayAt,
  dayTrack,
  describeMatchup,
  matchup,
  parseCompareQuery,
  progressAtDay,
  stageDay,
  uAt,
} from '../../src/lib/compare';
import { positionAt } from '../../src/lib/timelapse/timeline';
import { initCompare } from '../../src/scripts/compare';

const sunflower = getFlower('sunflower')!;
const cherry = getFlower('cherry-blossom')!;
const side = (id: string, lang: 'vi' | 'en' = 'en') => {
  const f = getFlower(id)!;
  return {
    id,
    name: f.text[lang].name,
    track: dayTrack(f.stages),
    daysToBloom: f.daysToBloom,
    stageNames: f.stages.map((s) => f.text[lang].stages[s.id]?.name ?? getDict(lang).stageNames[s.id]),
  };
};

describe('one clock for two species', () => {
  const track = dayTrack(sunflower.stages);

  it('adds up the middle of every stage estimate', () => {
    const expected = sunflower.stages.reduce((sum, s) => sum + (s.days[0] + s.days[1]) / 2, 0);
    expect(track.total).toBeCloseTo(expected);
  });

  it('maps days onto the species’ own timeline, monotonically, ending at 1', () => {
    expect(progressAtDay(track, 0)).toBe(0);
    expect(progressAtDay(track, -5)).toBe(0);
    expect(progressAtDay(track, track.total)).toBe(1);
    expect(progressAtDay(track, track.total * 10)).toBe(1);
    let prev = 0;
    for (let d = 0; d <= track.total; d += 0.5) {
      const p = progressAtDay(track, d);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
  });

  it('lands in the right stage on the right day', () => {
    const fullBloom = stageDay(track, 'full-bloom')!;
    expect(positionAt(track.timeline, progressAtDay(track, fullBloom)).segment.id).toBe('full-bloom');
    expect(bloomDay(track)).toBe(fullBloom);
    expect(stageDay(track, 'seed', 0)).toBe(0);
  });

  it('converts between slider position and days on both scales', () => {
    for (const scale of ['log', 'linear'] as const) {
      expect(dayAt(0, 5000, scale)).toBe(0);
      expect(dayAt(1, 5000, scale)).toBeCloseTo(5000);
      for (const day of [1, 30, 100, 2500]) expect(dayAt(uAt(day, 5000, scale), 5000, scale)).toBeCloseTo(day);
    }
    // The log axis gives the first 100 days far more room than the linear one.
    expect(uAt(100, 5000, 'log')).toBeGreaterThan(0.5);
    expect(uAt(100, 5000, 'linear')).toBe(0.02);
    expect(dayAt(0.5, 0, 'log')).toBe(0);
  });
});

describe('the headline of a comparison', () => {
  it('a sunflower is in full bloom while a cherry tree is still young, and blooms far sooner', () => {
    const m = matchup(side('cherry-blossom'), side('sunflower'));
    expect(m.fast).toBe('b');
    const cherryStage = positionAt(dayTrack(cherry.stages).timeline, m.otherProgress).segment.id;
    expect(['seed', 'germination', 'seedling']).toContain(cherryStage);
    expect(m.ratio).toBeGreaterThan(30);
  });

  it('reads as a sentence in each language', () => {
    const vi = describeMatchup(side('sunflower', 'vi'), side('cherry-blossom', 'vi'), getDict('vi').compare, 'vi');
    expect(vi).toMatch(/^Khi Hoa hướng dương nở rộ, khoảng .+ sau lúc bắt đầu, Hoa anh đào vẫn đang ở giai đoạn “.+”\./);
    expect(vi).toMatch(/Hoa anh đào cần thời gian gấp khoảng \d+ lần Hoa hướng dương/);
    const en = describeMatchup(side('cherry-blossom'), side('sunflower'), getDict('en').compare, 'en');
    expect(en).toMatch(/^When Sunflower is in full bloom/);
  });

  it('says when two species are about as fast, and when one is compared with itself', () => {
    const labels = getDict('en').compare;
    expect(describeMatchup(side('rose'), side('rose'), labels, 'en')).toBe(labels.sameFlower);
    const twin = { ...side('marigold'), id: 'twin', name: 'Twin' };
    expect(describeMatchup(side('marigold'), twin, labels, 'en')).toContain('take about the same time');
  });
});

describe('pairs and links', () => {
  const ids = FLOWERS.map((f) => f.id);

  it('suggests only species that exist, and contrasts every species with another one', () => {
    for (const [a, b] of SUGGESTED_PAIRS) {
      expect(ids).toContain(a);
      expect(ids).toContain(b);
    }
    for (const f of FLOWERS) {
      const other = contrastFor(f);
      expect(ids).toContain(other);
      expect(other).not.toBe(f.id);
    }
  });

  it('reads and writes the pair in the address, ignoring junk', () => {
    const defaults = { a: 'sunflower', b: 'cherry-blossom' };
    expect(parseCompareQuery('?a=tulip&b=lotus', ids, defaults)).toEqual({ a: 'tulip', b: 'lotus' });
    expect(parseCompareQuery('?a=<x>&b=', ids, defaults)).toEqual(defaults);
    expect(compareQuery(defaults, defaults)).toBe('');
    expect(compareQuery({ a: 'tulip', b: 'lotus' }, defaults)).toBe('?a=tulip&b=lotus');
  });
});

describe('compare script', () => {
  const dict = getDict('vi');
  const flowers = FLOWERS.map((f) => ({
    id: f.id,
    name: f.text.vi.name,
    href: `/vi/flowers/${f.slugs.vi}/`,
    alt: f.text.vi.altText,
    visual: f.visual,
    stages: f.stages,
    stageNames: f.stages.map((s) => f.text.vi.stages[s.id]?.name ?? dict.stageNames[s.id]),
    daysToBloom: f.daysToBloom,
    bloom: 'b',
  }));
  const config = { lang: 'vi', defaults: { a: 'sunflower', b: 'cherry-blossom' }, url: 'https://flowers.example.com/vi/compare/', artBase: '/art/moments/', labels: dict.compare, flowers };
  const options = FLOWERS.map((f) => `<option value="${f.id}">${f.id}</option>`).join('');
  const figure = (k: string) => `<figure data-compare-side="${k}"><img data-compare-poster /><span data-compare-live-art hidden><svg data-compare-art></svg></span>
    <a data-compare-name></a><span data-compare-stage></span><span data-compare-bloom></span></figure>`;
  const setup = (query = '') => {
    history.replaceState(null, '', `/vi/compare/${query}`);
    document.body.innerHTML = `<section data-compare data-config='${JSON.stringify(config).replace(/'/g, '&#39;')}'>
      <select data-compare-select="a">${options}</select><button data-compare-swap></button><select data-compare-select="b">${options}</select>
      <p data-compare-insight></p>${figure('a')}${figure('b')}
      <button data-compare-play disabled><span data-icon="play"></span><span data-icon="pause" hidden></span></button><button data-compare-restart disabled></button>
      <input type="range" min="0" max="1000" data-compare-scrub disabled /><output data-compare-day><strong></strong><span></span></output>
      <button data-compare-scale="log" aria-pressed="true"></button><button data-compare-scale="linear" aria-pressed="false"></button><p data-compare-scale-hint></p>
      <p data-compare-live></p></section><div data-share data-compare-share data-url=""></div>`;
    initCompare(document, { reducedMotion: () => false });
  };
  const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const change = (selector: string, value: string) => {
    const el = $<HTMLSelectElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  beforeEach(() => setup());

  it('opens on the telling moment and swaps the posters for live drawings', () => {
    expect($('[data-compare]').dataset.compareReady).toBe('true');
    expect($('[data-compare-insight]').textContent).toContain('Khi Hoa hướng dương nở rộ');
    expect($('[data-compare-side="a"] [data-compare-stage]').textContent).toContain('Nở rộ');
    expect($('[data-compare-side="a"] [data-compare-live-art]').hidden).toBe(false);
    expect($('[data-compare-side="a"] [data-compare-art]').innerHTML).toContain('<');
    expect($<HTMLImageElement>('[data-compare-side="a"] [data-compare-poster]').hidden).toBe(true);
    expect($<HTMLButtonElement>('[data-compare-play]').disabled).toBe(false);
    expect($('[data-compare-scrub]').getAttribute('aria-valuetext')).toMatch(/^Ngày \d+: Hoa hướng dương ở giai đoạn Nở rộ, Hoa anh đào ở giai đoạn/);
    expect(location.search).toBe('');
  });

  it('follows the pickers, the address and the share link', () => {
    change('[data-compare-select="b"]', 'lotus');
    expect(location.search).toBe('?a=sunflower&b=lotus');
    expect($('[data-compare-share]').dataset.url).toBe('https://flowers.example.com/vi/compare/?a=sunflower&b=lotus');
    expect($('[data-compare-side="b"] [data-compare-name]').textContent).toBe(getFlower('lotus')!.text.vi.name);
    $<HTMLButtonElement>('[data-compare-swap]').click();
    expect(location.search).toBe('?a=lotus&b=sunflower');
    expect($<HTMLSelectElement>('[data-compare-select="a"]').value).toBe('lotus');
  });

  it('opens a shared pair from the address', () => {
    setup('?a=tulip&b=mai');
    expect($<HTMLSelectElement>('[data-compare-select="a"]').value).toBe('tulip');
    expect($<HTMLSelectElement>('[data-compare-select="b"]').value).toBe('mai');
  });

  it('keeps the same day when switching to the true-to-scale axis', () => {
    const before = $('[data-compare-day] strong').textContent;
    const posBefore = Number($<HTMLInputElement>('[data-compare-scrub]').value);
    $<HTMLButtonElement>('[data-compare-scale="linear"]').click();
    expect($('[data-compare-scale="linear"]').getAttribute('aria-pressed')).toBe('true');
    expect($('[data-compare-day] strong').textContent).toBe(before);
    expect(Number($<HTMLInputElement>('[data-compare-scrub]').value)).toBeLessThan(posBefore);
    expect($('[data-compare-scale-hint]').textContent).toBe(dict.compare.scaleLinearHint);
  });

  it('scrubbing moves both plants and announces where they are', () => {
    const scrub = $<HTMLInputElement>('[data-compare-scrub]');
    scrub.value = '1000';
    scrub.dispatchEvent(new Event('input', { bubbles: true }));
    scrub.dispatchEvent(new Event('change', { bubbles: true }));
    expect($('[data-compare-side="a"] [data-compare-stage]').textContent).toContain(dict.compare.cycleDone);
    expect($('[data-compare-live]').textContent).toMatch(/^Ngày \d+:/);
  });

  it('play and pause toggle the button', () => {
    const play = $<HTMLButtonElement>('[data-compare-play]');
    play.click();
    expect($('[data-compare]').dataset.status).toBe('playing');
    expect(play.getAttribute('aria-label')).toBe(dict.compare.pause);
    expect($('[data-icon="pause"]').hidden).toBe(false);
    expect($('[data-icon="play"]').hidden).toBe(true);
    play.click();
    expect($('[data-compare]').dataset.status).toBe('paused');
    expect(play.getAttribute('aria-label')).toBe(dict.compare.play);
  });
});
