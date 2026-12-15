// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { FLOWERS } from '../../src/data';
import { dailyOrder, dailyPick, dayNumber, hash } from '../../src/lib/daily';
import { addDays } from '../../src/lib/planner';
import { initDailyFlower } from '../../src/scripts/daily-flower';

const candidates = FLOWERS.map((f) => ({ id: f.id, facts: f.text.vi.facts.length }));

describe('daily pick', () => {
  it('counts days from the epoch', () => {
    expect(dayNumber('1970-01-01')).toBe(0);
    expect(dayNumber('1970-01-02')).toBe(1);
    expect(dayNumber('2026-12-15') - dayNumber('2026-12-14')).toBe(1);
    expect(dayNumber('2027-01-01') - dayNumber('2026-12-31')).toBe(1);
  });

  it('is the same flower for everyone on the same date', () => {
    expect(dailyPick('2026-12-15', candidates)).toEqual(dailyPick('2026-12-15', [...candidates].reverse()));
  });

  it('gives every species a turn before any comes back', () => {
    const n = candidates.length;
    const ids = Array.from({ length: n }, (_, i) => dailyPick(addDays('2026-12-15', i), candidates).id);
    expect(new Set(ids).size).toBe(n);
  });

  it('brings a different fact the next time a species comes back', () => {
    const n = candidates.length;
    const first = dailyPick('2026-12-15', candidates);
    const again = dailyPick(addDays('2026-12-15', n), candidates);
    expect(again.id).toBe(first.id);
    expect(again.fact).not.toBe(first.fact);
    for (let i = 0; i < 400; i++) {
      const p = dailyPick(addDays('2026-01-01', i), candidates);
      expect(p.fact).toBeLessThan(candidates.find((c) => c.id === p.id)!.facts);
    }
  });

  it('does not walk through the data file in order', () => {
    const order = dailyOrder(FLOWERS.map((f) => f.id));
    expect(order).not.toEqual(FLOWERS.map((f) => f.id));
    expect([...order].sort()).toEqual(FLOWERS.map((f) => f.id).sort());
    expect(hash('rose')).toBe(hash('rose'));
  });

  it('refuses an empty list', () => {
    expect(() => dailyPick('2026-12-15', [])).toThrow();
  });
});

describe('daily flower script', () => {
  const flowers = FLOWERS.slice(0, 5).map((f) => ({ id: f.id, name: f.text.en.name, href: `/en/flowers/${f.slugs.en}/`, art: `/art/${f.id}.svg`, facts: f.text.en.facts }));
  const config = { lang: 'en', built: '2026-12-01', cta: 'Watch {name} grow', flowers };
  beforeEach(() => {
    document.body.innerHTML = `<article data-daily data-config='${JSON.stringify(config).replace(/'/g, '&#39;')}'>
      <a data-daily-art href="#"><img data-daily-img src="/art/x.svg" alt="" /></a>
      <h2><time data-daily-date datetime="2026-12-01">1 Dec</time></h2>
      <a data-daily-name href="#">x</a><p data-daily-fact>x</p><a data-daily-cta href="#">x</a></article>`;
  });

  it('shows the visitor’s own day, not the build day', () => {
    initDailyFlower(document, () => '2026-12-15');
    const pick = dailyPick('2026-12-15', flowers.map((f) => ({ id: f.id, facts: f.facts.length })));
    const flower = flowers.find((f) => f.id === pick.id)!;
    const box = document.querySelector<HTMLElement>('[data-daily]')!;
    expect(box.dataset.dailyId).toBe(flower.id);
    expect(box.dataset.dailyReady).toBe('true');
    expect(document.querySelector('[data-daily-name]')!.textContent).toBe(flower.name);
    expect(document.querySelector('[data-daily-name]')!.getAttribute('href')).toBe(flower.href);
    expect(document.querySelector('[data-daily-fact]')!.textContent).toBe(flower.facts[pick.fact]);
    expect(document.querySelector('[data-daily-cta]')!.textContent).toBe(`Watch ${flower.name} grow`);
    expect(document.querySelector<HTMLImageElement>('[data-daily-img]')!.getAttribute('src')).toBe(flower.art);
    const time = document.querySelector<HTMLTimeElement>('[data-daily-date]')!;
    expect(time.dateTime).toBe('2026-12-15');
    expect(time.textContent).toBe('Tuesday, December 15');
  });

  it('does nothing without its block', () => {
    document.body.innerHTML = '';
    expect(() => initDailyFlower(document, () => '2026-12-15')).not.toThrow();
  });
});
