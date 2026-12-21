## 2026-12-20

Please add an owner-written flight check under `evals/owner/` for future upstream syncs.
Cover launching Jetverse, boosting and returning to hover in Sunset City.

`CONTRACTS.md` is missing. Please add it if you want analytics payloads, event names, or the production-only rule treated as owned contracts.

Jetverse analytics now uses the provided website ID `01a294e3-e641-714d-a04b-57792f664049` and tracker `https://stats.bernoussama.com/a.js`. Production still needs a deploy before live visits appear.

## 2026-12-22

Jetverse leaderboards reuse the contract in `worker/race.js` and `worker/race.sql` unchanged. Two choices in `prototype/courses.js` are yours to confirm:
the board keys (`jet-<city>-<level>-1`), which can't change without emptying the boards, and the floors for a genuine run (300 m/s between checkpoints, 250 m/s overall, against a 114 m/s suit).
