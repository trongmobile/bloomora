import type { Lang } from '../data/types';
import { fmt } from '../i18n';
import { dailyPick } from '../lib/daily';
import { localIso, type Iso } from '../lib/planner';

interface DailyEntry {
  id: string;
  name: string;
  href: string;
  art: string;
  facts: string[];
}

interface Config {
  lang: Lang;
  /** Date the page was built for; the server's guess, corrected here to the visitor's own date. */
  built: Iso;
  cta: string;
  flowers: DailyEntry[];
}

/**
 * Re-picks "today's flower" for the visitor's own date. The page is static, so without this the
 * block would show the build day's flower until the next deploy.
 */
export function initDailyFlower(root: ParentNode = document, today: () => Iso = () => localIso()): void {
  const box = root.querySelector<HTMLElement>('[data-daily]');
  if (!box?.dataset.config) return;
  const cfg = JSON.parse(box.dataset.config) as Config;
  if (cfg.flowers.length === 0) return;
  const date = today();
  const pick = dailyPick(date, cfg.flowers.map((f) => ({ id: f.id, facts: f.facts.length })));
  const flower = cfg.flowers.find((f) => f.id === pick.id)!;

  const time = box.querySelector<HTMLTimeElement>('[data-daily-date]');
  if (time) {
    time.dateTime = date;
    time.textContent = new Intl.DateTimeFormat(cfg.lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(`${date}T12:00:00Z`),
    );
  }
  const name = box.querySelector<HTMLAnchorElement>('[data-daily-name]');
  if (name) {
    name.textContent = flower.name;
    name.href = flower.href;
  }
  const fact = box.querySelector<HTMLElement>('[data-daily-fact]');
  if (fact) fact.textContent = flower.facts[pick.fact] ?? '';
  const img = box.querySelector<HTMLImageElement>('[data-daily-img]');
  if (img && !img.src.endsWith(flower.art)) img.src = flower.art;
  const art = box.querySelector<HTMLAnchorElement>('[data-daily-art]');
  if (art) art.href = flower.href;
  const cta = box.querySelector<HTMLAnchorElement>('[data-daily-cta]');
  if (cta) {
    cta.href = flower.href;
    cta.textContent = fmt(cfg.cta, { name: flower.name });
  }
  box.dataset.dailyId = flower.id;
  box.dataset.dailyReady = 'true';
}
