// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/**
 * Runs the real Supabase migration in PGlite (Postgres in WebAssembly) with Supabase's API roles,
 * then calls it the way PostgREST does for a visitor: as the `anon` role.
 */
const MIGRATION = readFileSync(new URL('../../supabase/migrations/20261215090000_community_votes.sql', import.meta.url), 'utf8');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

let db: PGlite;

async function asAnon<T>(sql: string, params: unknown[] = []): Promise<T> {
  await db.exec('set role anon');
  try {
    const res = await db.query<{ r: T }>(sql, params);
    return res.rows[0]?.r as T;
  } finally {
    await db.exec('reset role');
  }
}

const cast = (target: string, voter: string, choice: string | null) =>
  asAnon<Record<string, number>>('select public.cast_vote($1, $2::uuid, $3) as r', [target, voter, choice]);
const counts = (target: string) => asAnon<Record<string, number>>('select public.vote_counts($1) as r', [target]);

beforeAll(async () => {
  db = new PGlite();
  // The roles a Supabase project already has.
  await db.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;');
  await db.exec(MIGRATION);
}, 30_000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec('truncate public.votes');
});

describe('community votes migration', () => {
  it('can be run twice', async () => {
    await expect(db.exec(MIGRATION)).resolves.toBeDefined();
  });

  it('counts answers per question', async () => {
    expect(await counts('flower:sunflower')).toEqual({});
    expect(await cast('flower:sunflower', A, 'grown')).toEqual({ grown: 1 });
    expect(await cast('flower:sunflower', B, 'trying')).toEqual({ grown: 1, trying: 1 });
    expect(await counts('flower:sunflower')).toEqual({ grown: 1, trying: 1 });
    // Other questions are separate.
    expect(await counts('flower:lotus')).toEqual({});
  });

  it('lets a voter change an answer and take it back, once per question', async () => {
    await cast('flower:sunflower', A, 'grown');
    await cast('flower:sunflower', A, 'grown');
    expect(await counts('flower:sunflower')).toEqual({ grown: 1 });
    expect(await cast('flower:sunflower', A, 'trying')).toEqual({ trying: 1 });
    expect(await cast('flower:sunflower', A, null)).toEqual({});
  });

  it('never touches another voter’s answer', async () => {
    await cast('flower:sunflower', A, 'grown');
    expect(await cast('flower:sunflower', B, null)).toEqual({ grown: 1 });
    expect(await cast('flower:sunflower', B, 'trying')).toEqual({ grown: 1, trying: 1 });
  });

  it('accepts guides with the heart only', async () => {
    expect(await cast('article:life-cycle', A, 'helpful')).toEqual({ helpful: 1 });
    await expect(cast('article:life-cycle', B, 'grown')).rejects.toThrow(/votes_choice_valid/);
    await expect(cast('flower:sunflower', B, 'helpful')).rejects.toThrow(/votes_choice_valid/);
  });

  it('rejects malformed questions and answers', async () => {
    for (const target of ['sunflower', 'flower:', 'flower:Sunflower', 'flower:sun flower', 'quiz:bloom', `flower:${'a'.repeat(80)}`]) {
      // Either check may be the one Postgres reports first; what matters is that the row is refused.
      await expect(cast(target, A, 'grown'), target).rejects.toThrow(/violates check constraint "votes_(target_format|choice_valid)"/);
    }
    await expect(cast('flower:sunflower', A, 'love')).rejects.toThrow(/votes_choice_valid/);
    await expect(asAnon('select public.cast_vote($1, null, $2) as r', ['flower:sunflower', 'grown'])).rejects.toThrow(/voter is required/);
  });

  it('keeps the table itself closed to visitors', async () => {
    await cast('flower:sunflower', A, 'grown');
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      try {
        await expect(db.query('select voter from public.votes')).rejects.toThrow(/permission denied/);
        await expect(db.query(`insert into public.votes (target, voter, choice) values ('flower:lotus', '${B}', 'grown')`)).rejects.toThrow(
          /permission denied/,
        );
        await expect(db.query("update public.votes set choice = 'trying'")).rejects.toThrow(/permission denied/);
        await expect(db.query('delete from public.votes')).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec('reset role');
      }
    }
    expect(await counts('flower:sunflower')).toEqual({ grown: 1 });
  });

  it('runs the functions with a fixed search path, as their owner', async () => {
    const res = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[] }>(
      "select proname, prosecdef, proconfig from pg_proc where proname in ('cast_vote', 'vote_counts') order by proname",
    );
    expect(res.rows).toEqual([
      { proname: 'cast_vote', prosecdef: true, proconfig: ['search_path=""'] },
      { proname: 'vote_counts', prosecdef: true, proconfig: ['search_path=""'] },
    ]);
  });

  it('slows down a burst of writes across the site, but still lets people take an answer back', async () => {
    const values = Array.from({ length: 120 }, (_, i) => `('flower:sunflower', '${String(i).padStart(8, '0')}-0000-4000-8000-000000000000', 'grown')`);
    await db.exec(`insert into public.votes (target, voter, choice) values ${values.join(',')}`);
    await expect(cast('flower:lotus', A, 'grown')).rejects.toMatchObject({ code: 'PT429' });
    expect(await cast('flower:sunflower', '00000000-0000-4000-8000-000000000000', null)).toEqual({ grown: 119 });
    // Older answers do not count towards the limit.
    await db.exec("update public.votes set updated_at = now() - interval '2 minutes'");
    expect(await cast('flower:lotus', A, 'grown')).toEqual({ grown: 1 });
  });
});
