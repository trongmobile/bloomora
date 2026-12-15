/**
 * Which guides to pin under a species' time-lapse. Only 4 articles name species directly, so
 * most species would otherwise get nothing; the plant group decides the guide that best explains
 * its timing (a bulb needs a cold spell, a tree needs years before it flowers…).
 */
import type { FlowerGroup } from '../data/types';

/** Article translation key that best explains each kind of plant. */
export const GROUP_GUIDE: Record<FlowerGroup, string> = {
  annual: 'life-cycle', // seed to seed in one season; annual vs perennial
  perennial: 'life-cycle',
  bulb: 'bloom-timing', // needs a cold spell (vernalisation)
  'shrub-tree': 'bloom-timing', // age and maturity before the first flowers
  aquatic: 'growth-stages',
  vine: 'flower-care',
};

/** How many guides sit right under the player; any others stay in the list lower down. */
export const PINNED_READING = 2;

export interface ReadingCandidate {
  translationKey: string;
  relatedFlowers: readonly string[];
}

/**
 * Guides for one species, best first: articles that name the species and also cover its kind of
 * plant, then articles that name it, then the guide for its kind. Ties keep the given order.
 */
export function pickReading<T extends ReadingCandidate>(flower: { id: string; group: FlowerGroup }, articles: readonly T[]): T[] {
  const guide = GROUP_GUIDE[flower.group];
  return articles
    .map((article, index) => ({
      article,
      index,
      score: (article.relatedFlowers.includes(flower.id) ? 2 : 0) + (article.translationKey === guide ? 1 : 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.article);
}
