/**
 * The planner's countdown card ("53 days to Tết"). Kept apart from story.ts, which pulls in the
 * whole illustration library, so the planner page can load that only when a card is made.
 */
import { fmt } from '../../i18n';
import type { StoryInput } from './frame';

export interface CountdownStoryData {
  /** e.g. "Counting down to Tết". */
  kicker: string;
  /** e.g. "53 days to go". */
  title: string;
  /** The visitor's own message, or the goal date. */
  subtitle: string;
  /** Flower name. */
  headline: string;
  /** e.g. "Expected to bloom 12/1 – 2/2". */
  detail: string;
  artInner: string;
  /** Share of the time from the start date to the goal that has passed (0..1); omit for no bar. */
  elapsed?: number;
  disclaimer: string;
  brandUrl: string;
  tint: string;
}

/** The planner's countdown card: days left to the goal, with the flower in full bloom. */
export function countdownStory(d: CountdownStoryData): StoryInput {
  return {
    kicker: d.kicker,
    title: d.title,
    subtitle: d.subtitle,
    art: { inner: d.artInner },
    headline: d.headline,
    detail: d.detail,
    progress: d.elapsed === undefined ? undefined : { value: d.elapsed, ticks: [] },
    disclaimer: d.disclaimer,
    watermark: d.brandUrl,
    tint: d.tint,
  };
}

/** "53 days to go", "1 day to go" or "It's today!"; undefined once the goal has passed. */
export function countdownTitle(daysLeft: number, labels: { cardDays: string; cardOneDay: string; cardToday: string }): string | undefined {
  if (daysLeft < 0) return undefined;
  if (daysLeft === 0) return labels.cardToday;
  if (daysLeft === 1) return labels.cardOneDay;
  return fmt(labels.cardDays, { n: daysLeft });
}
