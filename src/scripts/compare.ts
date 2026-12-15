import type { FlowerVisual, Lang, StageTiming } from '../data/types';
import { fmt } from '../i18n';
import { renderFlowerInner } from '../lib/art';
import {
  compareQuery,
  dayAt,
  dayTrack,
  describeMatchup,
  matchup,
  parseCompareQuery,
  progressAtDay,
  uAt,
  type ComparePair,
  type DayTrack,
  type MatchupLabels,
  type Scale,
} from '../lib/compare';
import { formatDays } from '../lib/duration';
import { bioStateAt } from '../lib/timelapse/keyframes';
import { positionAt } from '../lib/timelapse/timeline';

interface Entry {
  id: string;
  name: string;
  href: string;
  alt: string;
  visual: FlowerVisual;
  stages: StageTiming[];
  stageNames: string[];
  daysToBloom: [number, number];
  bloom: string;
}

interface Config {
  lang: Lang;
  defaults: ComparePair;
  url: string;
  artBase: string;
  labels: Record<string, string>;
  flowers: Entry[];
}

/** Wall-clock length of one sweep from day 0 to the end of the longer life. */
export const SWEEP_MS = 24_000;
/** With reduced motion, Play steps instead of animating. */
const REDUCED_STEP = 0.08;
const REDUCED_STEP_MS = 900;

export interface CompareDeps {
  reducedMotion?: () => boolean;
}

type Key = 'a' | 'b';

interface Side {
  entry: Entry;
  track: DayTrack;
  /** Progress last drawn, so the SVG is only rebuilt when the plant visibly changes. */
  drawn: number;
}

/** Two time-lapses on one clock of real days (see lib/compare.ts). */
export function initCompare(root: ParentNode = document, deps: CompareDeps = {}): void {
  const box = root.querySelector<HTMLElement>('[data-compare]');
  if (!box?.dataset.config) return;
  const cfg = JSON.parse(box.dataset.config) as Config;
  const L = cfg.labels;
  const ids = cfg.flowers.map((f) => f.id);
  if (ids.length === 0) return;
  const reducedMotion =
    deps.reducedMotion ?? (() => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const q = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = box) => scope.querySelector<T>(selector);
  const selects = { a: q<HTMLSelectElement>('[data-compare-select="a"]'), b: q<HTMLSelectElement>('[data-compare-select="b"]') };
  const figures = { a: q('[data-compare-side="a"]'), b: q('[data-compare-side="b"]') };
  const playBtn = q<HTMLButtonElement>('[data-compare-play]');
  const restartBtn = q<HTMLButtonElement>('[data-compare-restart]');
  const scrub = q<HTMLInputElement>('[data-compare-scrub]');
  const dayOut = q('[data-compare-day]');
  const insight = q('[data-compare-insight]');
  const scaleBtns = [...box.querySelectorAll<HTMLButtonElement>('[data-compare-scale]')];
  const scaleHint = q('[data-compare-scale-hint]');
  const live = q('[data-compare-live]');
  const share = root.querySelector<HTMLElement>('[data-compare-share]');
  if (!selects.a || !selects.b || !figures.a || !figures.b || !scrub) return;

  const entry = (id: string): Entry => cfg.flowers.find((f) => f.id === id) ?? cfg.flowers[0]!;
  const pair = parseCompareQuery(location.search, ids, cfg.defaults);
  let scale: Scale = 'log';
  let u = 0;
  let playing = false;
  let frame = 0;
  let timer = 0;
  let sides!: Record<Key, Side>;
  let span = 1;

  const asMatchup = (s: Side) => ({ id: s.entry.id, name: s.entry.name, track: s.track, daysToBloom: s.entry.daysToBloom, stageNames: s.entry.stageNames });
  const telling = (): number => uAt(matchup(asMatchup(sides.a), asMatchup(sides.b)).day, span, scale);

  const stageAt = (s: Side, day: number) => {
    const pos = positionAt(s.track.timeline, progressAtDay(s.track, day));
    return { pos, name: s.entry.stageNames[pos.index] ?? pos.segment.id };
  };

  const valueText = (day: number): string =>
    fmt(L.valueText!, {
      n: Math.round(day),
      a: sides.a.entry.name,
      sa: stageAt(sides.a, day).name,
      b: sides.b.entry.name,
      sb: stageAt(sides.b, day).name,
    });

  /** Species changed: names, links, the sentence, the address and the share link. */
  const load = (): void => {
    sides = {
      a: { entry: entry(pair.a), track: dayTrack(entry(pair.a).stages), drawn: -1 },
      b: { entry: entry(pair.b), track: dayTrack(entry(pair.b).stages), drawn: -1 },
    };
    span = Math.max(sides.a.track.total, sides.b.track.total);
    for (const key of ['a', 'b'] as const) {
      const s = sides[key];
      selects[key]!.value = s.entry.id;
      const fig = figures[key]!;
      const name = q<HTMLAnchorElement>('[data-compare-name]', fig);
      if (name) {
        name.textContent = s.entry.name;
        name.href = s.entry.href;
      }
      const bloom = q('[data-compare-bloom]', fig);
      if (bloom) bloom.textContent = s.entry.bloom;
      q('[data-compare-art]', fig)?.setAttribute('aria-label', s.entry.alt);
    }
    box.setAttribute('aria-label', fmt(L.region!, { a: sides.a.entry.name, b: sides.b.entry.name }));
    if (insight) insight.textContent = describeMatchup(asMatchup(sides.a), asMatchup(sides.b), L as unknown as MatchupLabels, cfg.lang);
    const query = compareQuery(pair, cfg.defaults);
    try {
      history.replaceState(null, '', `${location.pathname}${query}${location.hash}`);
    } catch {
      /* some embedded contexts forbid it; the page still works */
    }
    if (share) share.dataset.url = `${cfg.url}${query}`;
  };

  const draw = (): void => {
    const day = dayAt(u, span, scale);
    for (const key of ['a', 'b'] as const) {
      const s = sides[key];
      const fig = figures[key]!;
      const progress = progressAtDay(s.track, day);
      const { pos, name } = stageAt(s, day);
      const line = q('[data-compare-stage]', fig);
      if (line) {
        const base = `${fmt(L.stageOf!, { n: pos.index + 1, total: s.track.timeline.segments.length })} · ${name}`;
        line.textContent = day >= s.track.total ? `${base} · ${L.cycleDone}` : base;
      }
      const art = q<SVGSVGElement>('[data-compare-art]', fig);
      if (art && Math.abs(progress - s.drawn) > 0.0004) {
        art.innerHTML = renderFlowerInner(s.entry.visual, bioStateAt(s.track.timeline, progress), { idPrefix: `cmp-${key}` });
        s.drawn = progress;
        const wrap = q('[data-compare-live-art]', fig);
        if (wrap?.hidden) {
          wrap.hidden = false;
          const poster = q('[data-compare-poster]', fig);
          if (poster) poster.hidden = true;
        }
      }
    }
    scrub.value = String(Math.round(u * 1000));
    scrub.setAttribute('aria-valuetext', valueText(day));
    if (dayOut) {
      const strong = dayOut.querySelector('strong');
      const approx = dayOut.querySelector('span');
      if (strong) strong.textContent = fmt(L.day!, { n: Math.round(day) });
      if (approx) approx.textContent = fmt(L.dayApprox!, { human: formatDays(day, cfg.lang) });
    }
  };

  const announce = (): void => {
    if (live && !playing) live.textContent = valueText(dayAt(u, span, scale));
  };

  const setPlaying = (on: boolean): void => {
    playing = on;
    box.dataset.status = on ? 'playing' : u >= 1 ? 'ended' : 'paused';
    if (playBtn) {
      const label = on ? L.pause! : L.play!;
      playBtn.setAttribute('aria-label', label);
      playBtn.title = label;
      playBtn.querySelector<HTMLElement>('[data-icon="play"]')?.toggleAttribute('hidden', on);
      playBtn.querySelector<HTMLElement>('[data-icon="pause"]')?.toggleAttribute('hidden', !on);
    }
  };

  const stop = (): void => {
    cancelAnimationFrame(frame);
    window.clearInterval(timer);
    setPlaying(false);
    announce();
  };

  const play = (): void => {
    if (u >= 1) u = 0;
    setPlaying(true);
    if (reducedMotion()) {
      draw();
      timer = window.setInterval(() => {
        u = Math.min(1, u + REDUCED_STEP);
        draw();
        if (u >= 1) stop();
      }, REDUCED_STEP_MS);
      return;
    }
    let last = performance.now();
    const step = (now: number): void => {
      const dt = now - last;
      if (dt >= 33) {
        // Clamp so a background tab never makes the plants jump ahead.
        u = Math.min(1, u + Math.min(dt, 100) / SWEEP_MS);
        last = now;
        draw();
      }
      if (u >= 1) stop();
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  const pick = (): void => {
    load();
    if (!playing) u = telling();
    draw();
    announce();
  };

  for (const key of ['a', 'b'] as const) {
    selects[key]!.addEventListener('change', () => {
      pair[key] = ids.includes(selects[key]!.value) ? selects[key]!.value : pair[key];
      pick();
    });
  }
  q('[data-compare-swap]')?.addEventListener('click', () => {
    [pair.a, pair.b] = [pair.b, pair.a];
    load();
    draw();
    announce();
  });
  playBtn?.addEventListener('click', () => (playing ? stop() : play()));
  restartBtn?.addEventListener('click', () => {
    stop();
    u = 0;
    play();
  });
  scrub.addEventListener('input', () => {
    if (playing) stop();
    u = Number(scrub.value) / 1000;
    draw();
  });
  scrub.addEventListener('change', announce);
  for (const btn of scaleBtns) {
    btn.addEventListener('click', () => {
      const next = btn.dataset.compareScale === 'linear' ? 'linear' : 'log';
      if (next === scale) return;
      const day = dayAt(u, span, scale);
      scale = next;
      u = uAt(day, span, scale); // same day, new position on the axis
      for (const b of scaleBtns) b.setAttribute('aria-pressed', String(b.dataset.compareScale === scale));
      if (scaleHint) scaleHint.textContent = scale === 'linear' ? L.scaleLinearHint! : L.scaleLogHint!;
      draw();
      announce();
    });
  }

  load();
  u = telling();
  draw();
  for (const el of [playBtn, restartBtn, scrub, ...scaleBtns]) if (el) el.disabled = false;
  setPlaying(false);
  box.dataset.compareReady = 'true';
}
