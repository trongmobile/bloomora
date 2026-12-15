import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOWERS } from '../../src/data';
import { GROUP_GUIDE, PINNED_READING, pickReading } from '../../src/lib/reading';

/** The article front matter that matters here, read straight from the Markdown files. */
function articles(lang: 'vi' | 'en') {
  const dir = join('src/content/articles', lang);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const text = readFileSync(join(dir, f), 'utf8');
      const key = /^translationKey:\s*(\S+)/m.exec(text)![1]!;
      const related = /^relatedFlowers:\s*\[([^\]]*)\]/m.exec(text)?.[1] ?? '';
      return { file: f, translationKey: key, relatedFlowers: related.split(',').map((s) => s.trim()).filter(Boolean) };
    });
}

describe('guides pinned under the player', () => {
  it('every plant group points at a guide that exists in both languages', () => {
    for (const lang of ['vi', 'en'] as const) {
      const keys = articles(lang).map((a) => a.translationKey);
      for (const [group, key] of Object.entries(GROUP_GUIDE)) expect(keys, `${lang} ${group}`).toContain(key);
    }
  });

  it('every species gets at least one guide', () => {
    for (const lang of ['vi', 'en'] as const) {
      const list = articles(lang);
      for (const flower of FLOWERS) expect(pickReading(flower, list).length, `${lang} ${flower.id}`).toBeGreaterThan(0);
    }
  });

  it('puts the guide that names the species and its kind of plant first', () => {
    const tulip = FLOWERS.find((f) => f.id === 'tulip')!; // a bulb, named by three articles
    const picked = pickReading(tulip, articles('en')).map((a) => a.translationKey);
    expect(picked[0]).toBe('bloom-timing'); // why a tulip needs a cold winter
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(picked.length);
  });

  it('falls back to the guide for the plant group when no article names the species', () => {
    const list = articles('vi');
    const unnamed = FLOWERS.filter((f) => !list.some((a) => a.relatedFlowers.includes(f.id)));
    expect(unnamed.length).toBeGreaterThan(0);
    for (const f of unnamed) expect(pickReading(f, list).map((a) => a.translationKey)).toEqual([GROUP_GUIDE[f.group]]);
  });

  it('keeps the original order for ties and pins at most two', () => {
    const list = [
      { translationKey: 'x', relatedFlowers: ['rose'] },
      { translationKey: 'y', relatedFlowers: ['rose'] },
      { translationKey: 'z', relatedFlowers: [] },
    ];
    expect(pickReading({ id: 'rose', group: 'vine' }, list).map((a) => a.translationKey)).toEqual(['x', 'y']);
    expect(PINNED_READING).toBe(2);
  });
});
