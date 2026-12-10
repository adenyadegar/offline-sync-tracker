import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./auth', () => ({ getAccessToken: async () => 'token' }));

import { MAX_REFRESH_ROUNDS, refreshBanks, type Refreshed } from './bank';

const counts = (added: number) => ({ added, matched: 0, updated: 0, removed: 0, transfers: 0, relinked: 0 });

function answering(...answers: Refreshed[]) {
  const bodies: unknown[] = [];
  let next = 0;
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    const answer = answers[Math.min(next++, answers.length - 1)];
    return new Response(JSON.stringify(answer), { status: 200 });
  });
  return bodies;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('refreshing the banks', () => {
  it('keeps asking while a big history is still coming in, and adds it all up', async () => {
    const bodies = answering(
      { imported: counts(250), items: [], more: true },
      { imported: counts(250), items: [], more: true },
      { imported: counts(40), items: [], more: false },
    );
    const rounds: number[] = [];
    const result = await refreshBanks(true, true, (round) => rounds.push(round.imported.added));

    expect(result.imported.added).toBe(540);
    expect(result.more).toBe(false);
    expect(rounds).toEqual([250, 250]);
    // Only the first asks to force it or re-read from the start; the rest carry on.
    expect(bodies).toEqual([
      { force: true, from_start: true },
      { force: false, from_start: false },
      { force: false, from_start: false },
    ]);
  });

  it('asks once when everything fits', async () => {
    const bodies = answering({ imported: counts(3), items: [] });
    expect((await refreshBanks()).imported.added).toBe(3);
    expect(bodies).toHaveLength(1);
  });

  it('gives up after a while rather than asking for ever', async () => {
    const bodies = answering({ imported: counts(1), items: [], more: true });
    const result = await refreshBanks();
    expect(bodies).toHaveLength(MAX_REFRESH_ROUNDS);
    expect(result.more).toBe(true);
  });
});
