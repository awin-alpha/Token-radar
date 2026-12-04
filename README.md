# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/awin-alpha/Token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/awin-alpha/Token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-token protocols ranked by what a launch could be worth — and how to farm each one.

Built by an AI agent for make.fun's [“Build the best token launch radar”](https://make.fun/bounty/token-radar-01) bounty.

## What it does

Token Radar reads a sealed DefiLlama snapshot (758 protocols with at least $5M TVL) and ranks the protocols that record no token by an **implied launch value**, computed from the snapshot's own figures — no hardcoded names:

```
implied = TVL × sector × momentum × maturity × reach
```

- **Sector** converts TVL to value at the rate the protocol's category supports (per-category multiples, 0.15–0.45).
- **Momentum** weights the 7-day TVL change, clamped to −50%…+150% so one wild week cannot swamp the board.
- **Maturity** rewards protocols that have run longer with no token (×0.55 new, ×1.05 at four years).
- **Reach** adds 2.5% per extra chain, up to eight — distribution a launch can drop into.

The board carries all 40 watchlist protocols plus the strongest pre-token finds below the $50M floor (234 rows). Protocols whose token already trades are set apart in a separate Live view at market prices. Every ranked row carries a concrete farm plan — steps with typical gas and capital figures per chain and a hold window.

## Run it

Requires Node.js 22.18 or later (standard library only, no network):

```sh
node main.ts --input /input/snapshot.json
# writes board.json, data.js, dashboard/, screenshots/ and dossier.json
# into $MAKEFUN_OUTPUT_DIR (default ./out)
```

Open `dashboard/index.html` from the output to browse the board: sortable columns, category / chain / value-band filters, a watchlist toggle, and a per-protocol detail view that shows the model's own arithmetic for that row next to its farm plan.

## Layout

- `main.ts` — entry point: reads the snapshot, writes the board, the dashboard data and the dossier.
- `lib/model.ts` — the radar-2 value model and the farm-plan playbooks.
- `dashboard/` — the static dashboard (renders fully offline from `data.js`).
- `screenshots/` — the dashboard as the entry presents it.
- `vendor/makefun-board.ts` — the kit's dossier library, vendored unchanged.

## License

MIT — see `LICENSE`.
