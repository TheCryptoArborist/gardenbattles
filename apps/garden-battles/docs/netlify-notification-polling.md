# Netlify notification polling

The Railway `gardenbattles` service runs `startNftreeTelegramNotifier`.
Before this change its 30-second loop queried all five Netlify notification
feeds on every pass, even when no player had produced a new event:

| Feed | Minimum interval after a successful poll |
| --- | --- |
| Canopy Breaker completed runs | 5 minutes |
| TREE FORCE completed runs | 5 minutes |
| Arcade streak milestones | 5 minutes |
| Arcade badge unlocks | 5 minutes |
| Grove Chess invitations | 1 minute |

The outer loop still runs every 30 seconds. Actual delivery can take an extra
loop tick and upstream processing time. Saved-result Telegram announcements
are intentionally less immediate; gameplay and score saving are unaffected.
Chess invitations expire after 15 minutes and retain their expiry validation.

The scheduler has no persisted cursors and does not modify feed data. Existing
pagination, five-minute milestone overlap, delivery ledgers and startup
baselines remain in the feed implementations. Each feed runs immediately on
startup using its persisted state. Failed polls retry after 30 seconds, then
60, 120, 240 and at most 300 seconds; success resets backoff. No concurrent poll
for the same feed is allowed. Weekly collection retains its independent
five-minute cadence, so delayed notifications do not delay weekly ingestion.

For an idle process with no pagination or retries, four feeds move from 120
requests/hour each to at most 12; chess moves from 120 to at most 60. Including
the unchanged two weekly completion-feed reads (24/hour), the modeled traffic
is 624 -> 132 requests/hour, about 79% less, or 11,808 fewer requests/day.
This is a request estimate, not a Netlify credit estimate.

## Evidence and release checks

On December 10, 2026 UTC, Railway's live deployment was
`fce8bf3e-571b-4903-8243-4c6e97f34e17`, source commit
`c75b8763f3bfa94b04714a32f210f5dac2fa2e6c` on
`codex/recovered-gardenbattles-20260624`. The source URLs, 30-second timer,
`kind=badges` and five-minute `after` lookback match Netlify's observed Node
requests. Six-day totals were approximately 34,500 combined streak/badge,
18,900 TREE FORCE, 18,300 Canopy and 17,200 chess requests.

Swap-quote Node traffic is separate: daily buckets showed most requests on
December 4-6, with batched amounts in the latest samples on December 9 and no
requests in the latest hour checked. Its caller is not established by this
change. No swap, quote freshness, wallet, gameplay, reward or Netlify handler
code is modified.

Run `node --test server/*.test.mjs` and `npm run build` from this app directory.
All network calls and Telegram sends in the tests are mocked; do not run the
live notifier for verification or reset its persisted state.

After deployment, verify Railway SUCCESS, then compare Netlify request counts
for the five URLs over equal windows. Inspect logs for new feed errors. Preserve
the volume and `nftree-telegram-state.json`; rolling back this source change
restores the old cadence without resetting progress.
