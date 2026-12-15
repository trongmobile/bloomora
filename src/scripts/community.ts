import type { Lang } from '../data/types';
import { fmt } from '../i18n';
import {
  applyVote,
  castVote,
  fetchVoteCounts,
  isVoteChoice,
  isVoterId,
  newVoterId,
  type VoteChoice,
  type VoteCounts,
  type VoteEndpoint,
  type VoteKind,
} from '../lib/community';

/** Random id this browser votes under; made on the first vote, never before. */
export const VOTER_KEY = 'bloomora-voter';
/** This browser's own answers, { "flower:sunflower": "grown" }, so its buttons show as pressed. */
export const VOTES_KEY = 'bloomora-votes';

interface Plural {
  one: string;
  other: string;
}

interface Config {
  url: string;
  key: string;
  lang: Lang;
  counts: Record<string, Plural>;
  empty: string;
  thanks: string;
  removed: string;
  failed: string;
}

export interface PollDeps {
  fetch?: typeof fetch;
  storage?: Storage | null;
  /** Calls `load` once the poll is close to the viewport. Defaults to an IntersectionObserver. */
  whenNear?: (el: Element, load: () => void) => void;
}

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readVotes(storage: Storage | null): Record<string, unknown> {
  try {
    const all: unknown = JSON.parse(storage?.getItem(VOTES_KEY) ?? '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? (all as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeVote(storage: Storage | null, target: string, choice: string | null): void {
  try {
    const all = readVotes(storage);
    if (choice) all[target] = choice;
    else delete all[target];
    storage?.setItem(VOTES_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the vote still counts, the button just will not remember it.
  }
}

let pageVoter: string | undefined;

/** The id this browser votes under, made and saved on first use. Without storage it lasts one page view. */
export function voterId(storage: Storage | null): string {
  try {
    const saved = storage?.getItem(VOTER_KEY);
    if (isVoterId(saved)) return saved;
    if (storage) {
      const id = newVoterId();
      storage.setItem(VOTER_KEY, id);
      return id;
    }
  } catch {
    // Fall through to an id for this page view only.
  }
  return (pageVoter ??= newVoterId());
}

function whenNearViewport(el: Element, load: () => void): void {
  if (typeof IntersectionObserver === 'undefined') {
    load();
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      load();
    },
    { rootMargin: '400px 0px' },
  );
  io.observe(el);
}

/**
 * Wires every [data-poll] on the page. Counts are only fetched when the poll comes near the
 * viewport, so a visitor who never scrolls that far never contacts the database.
 */
export function initPolls(root: ParentNode = document, deps: PollDeps = {}): void {
  const fetchImpl = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const storage = deps.storage === undefined ? browserStorage() : deps.storage;
  const whenNear = deps.whenNear ?? whenNearViewport;

  for (const slot of root.querySelectorAll<HTMLElement>('[data-poll]')) {
    if (slot.dataset.pollWired || !slot.dataset.config) continue;
    slot.dataset.pollWired = 'true';
    const cfg = JSON.parse(slot.dataset.config) as Config;
    const kind = slot.dataset.kind as VoteKind;
    const target = slot.dataset.target ?? '';
    const ep: VoteEndpoint = { url: cfg.url, key: cfg.key };
    const panel = slot.querySelector<HTMLElement>('[data-poll-panel]');
    const group = slot.querySelector<HTMLElement>('[role="group"]');
    const countsEl = slot.querySelector<HTMLElement>('[data-poll-counts]');
    const statusEl = slot.querySelector<HTMLElement>('[data-poll-status]');
    const buttons = [...slot.querySelectorAll<HTMLButtonElement>('[data-choice]')];
    if (!panel || !countsEl || buttons.length === 0) continue;

    const plural = new Intl.PluralRules(cfg.lang);
    const number = new Intl.NumberFormat(cfg.lang);
    const saved = readVotes(storage)[target];
    let mine: VoteChoice | null = isVoteChoice(kind, saved) ? saved : null;
    let counts: VoteCounts = {};
    let pending = false;

    const render = () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.choice === mine));
      const parts = buttons
        .map((b) => b.dataset.choice!)
        .filter((ch) => (counts[ch] ?? 0) > 0)
        .map((ch) => {
          const n = counts[ch]!;
          const forms = cfg.counts[ch];
          return forms ? fmt(plural.select(n) === 'one' ? forms.one : forms.other, { n: number.format(n) }) : '';
        })
        .filter(Boolean);
      countsEl.textContent = parts.length > 0 ? parts.join(' · ') : cfg.empty;
    };

    const say = (msg: string) => {
      if (statusEl) statusEl.textContent = msg;
    };

    whenNear(slot, () => {
      fetchVoteCounts(ep, target, fetchImpl).then(
        (res) => {
          counts = res;
          // The database was reset or the answer removed there: stop showing it as ours.
          if (mine && (counts[mine] ?? 0) === 0) {
            mine = null;
            writeVote(storage, target, null);
          }
          render();
          panel.hidden = false;
          slot.dataset.pollState = 'ready';
        },
        () => {
          // Blocked, offline or the project is paused: leave the panel hidden, the page is unaffected.
          slot.dataset.pollState = 'unavailable';
        },
      );
    });

    for (const button of buttons) {
      button.addEventListener('click', async () => {
        const choice = button.dataset.choice;
        if (pending || !isVoteChoice(kind, choice)) return;
        const before = { counts, mine };
        const next = mine === choice ? null : choice;
        counts = applyVote(counts, mine, next);
        mine = next;
        pending = true;
        group?.setAttribute('aria-busy', 'true');
        say('');
        render();
        try {
          counts = await castVote(ep, target, voterId(storage), next, fetchImpl);
          writeVote(storage, target, next);
          say(next ? cfg.thanks : cfg.removed);
        } catch {
          ({ counts, mine } = before);
          say(cfg.failed);
        } finally {
          pending = false;
          group?.removeAttribute('aria-busy');
          render();
        }
      });
    }
  }
}
