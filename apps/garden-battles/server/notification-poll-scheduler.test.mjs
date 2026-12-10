import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationPollScheduler, SAVED_RESULT_POLL_MS, CHESS_INVITATION_POLL_MS } from './notification-poll-scheduler.mjs';
import { pollStreakMilestones } from './arcade-streak-telegram.mjs';
import { pollGroveChessInvitations } from './grove-chess-telegram.mjs';

test('ten idle minutes reduce saved-result requests 90% and invitations 50%', async () => {
  let clock = 0;
  const due = createNotificationPollScheduler({ now: () => clock });
  const counts = { streaks: 0, badges: 0, canopy: 0, treeforce: 0, chess: 0 };
  for (; clock < 600_000; clock += 30_000) {
    for (const key of Object.keys(counts)) {
      await due(key, key === 'chess' ? CHESS_INVITATION_POLL_MS : SAVED_RESULT_POLL_MS, async () => { counts[key]++; });
    }
  }
  assert.deepEqual(counts, { streaks: 2, badges: 2, canopy: 2, treeforce: 2, chess: 10 });
});

test('slow jobs never overlap and their interval starts after completion', async () => {
  let clock = 0, release, calls = 0;
  const due = createNotificationPollScheduler({ now: () => clock });
  const first = due('slow', 300_000, () => { calls++; return new Promise(resolve => { release = resolve; }); });
  clock = 600_000;
  assert.equal(await due('slow', 300_000, async () => { calls++; }), false);
  release(); await first;
  clock = 899_999;
  assert.equal(await due('slow', 300_000, async () => { calls++; }), false);
  clock++;
  assert.equal(await due('slow', 300_000, async () => { calls++; }), true);
  assert.equal(calls, 2);
});

test('failures back off independently, cap at five minutes and reset on success', async () => {
  let clock = 0;
  const due = createNotificationPollScheduler({ now: () => clock });
  for (const delay of [30_000, 60_000, 120_000, 240_000, 300_000, 300_000]) {
    await assert.rejects(due('failed', 60_000, async () => { throw Error('offline'); }), /offline/);
    assert.equal(await due('other-' + clock, 60_000, async () => {}), true);
    clock += delay - 1;
    assert.equal(await due('failed', 60_000, async () => assert.fail('early retry')), false);
    clock++;
  }
  await due('failed', 60_000, async () => {});
  clock += 60_000;
  await assert.rejects(due('failed', 60_000, async () => { throw Error('offline'); }), /offline/);
  clock += 30_000;
  assert.equal(await due('failed', 60_000, async () => {}), true);
});

test('events arriving between slower polls drain all pages once using the saved cursor', async () => {
  let clock = 1_800_000_000_000;
  const initial = clock, delivered = [], urls = [];
  const state = { arcadeStreak: { lastScan: initial, deliveries: {}, activationSent: true } };
  const due = createNotificationPollScheduler({ now: () => clock });
  const entries = [1, 2].map((n) => ({ id: String(n).repeat(32), at: initial + n * 60_000, days: 3, date: '2027-01-15', walletLabel: '0x123456…abcdef', badges: [] }));
  const poll = () => pollStreakMilestones({ state, save() {}, now: clock, send: async m => delivered.push(m), fetchFn: async url => {
    const u = new URL(url); urls.push(u);
    const key = u.searchParams.get('key');
    const index = key ? entries.findIndex(e => e.id === key) + 1 : 0;
    const entry = entries[index];
    const available = entry && entry.at <= clock;
    return { ok: true, json: async () => ({ entries: available ? [entry] : [], hasMore: available && index === 0, cursor: { at: available ? entry.at : clock, key: available ? entry.id : '' } }) };
  } });
  await due('streaks', SAVED_RESULT_POLL_MS, poll);
  clock += 120_000;
  assert.equal(await due('streaks', SAVED_RESULT_POLL_MS, poll), false);
  clock = initial + 300_000;
  await due('streaks', SAVED_RESULT_POLL_MS, poll);
  assert.equal(delivered.length, 2);
  assert.equal(Number(urls[1].searchParams.get('after')), initial - 300_000);
  clock += 300_000;
  await due('streaks', SAVED_RESULT_POLL_MS, poll);
  assert.equal(delivered.length, 2, 'lookback does not duplicate announcements');
  assert.equal(state.arcadeStreak.lastScan, clock);
});

test('invitation created between polls is delivered before expiry and never repeated', async () => {
  let clock = 1_800_000_000_000;
  const createdAt = clock + 1, delivered = [];
  const state = {};
  const entry = { id: '12345678-1234-4123-8123-123456789abc', createdAt, expiresAt: createdAt + 900_000, status: 'waiting' };
  const due = createNotificationPollScheduler({ now: () => clock });
  const poll = () => pollGroveChessInvitations({ state, save() {}, now: () => clock, send: async m => delivered.push(m), fetchFn: async () => ({ ok: true, json: async () => ({ entries: clock > createdAt ? [entry] : [] }) }) });
  await due('chess', CHESS_INVITATION_POLL_MS, poll);
  clock += 60_000;
  await due('chess', CHESS_INVITATION_POLL_MS, poll);
  assert.equal(delivered.length, 1);
  clock += 60_000;
  await due('chess', CHESS_INVITATION_POLL_MS, poll);
  assert.equal(delivered.length, 1);
});
