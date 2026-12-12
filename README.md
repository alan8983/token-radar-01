# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/alan8983/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/alan8983/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun bounty: it reads the sealed DefiLlama snapshot, finds the protocols that still record no token and are not a wrapped or staked product of one that trades, and ranks them by what their launch would be worth. The model (radar-3) computes an implied launch value from the snapshot's own figures only — TVL, seven-day growth, age, and chain breadth — and every ranked protocol carries a concrete eight-step farm plan with costs and timing. The dashboard is a static page that renders offline: the board, a detail view with the full multiplier breakdown for each protocol, filters, a top-10 glance strip, and a model sandbox that re-scores the board live.

## Run it

Needs Node.js 22.18 or later, standard library only.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

This writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`. Open `out/dashboard/index.html` in a browser to read the board.

---

Entered on [make.fun](https://make.fun/?ref=atk9rr8z&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards
