# Donchian Breakout — cbBTC 24h Race Bot

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/ghulamchaidar/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/ghulamchaidar/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A bot that trades Coinbase Wrapped BTC (cbBTC) on 1-minute on-chain prices
with $1,000 of paper money, entered in make.fun's
[Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261130-0200)
bounty ($100, 50 places paid). Nothing is traded for real.

## Strategy

Slow Donchian channel breakout, long only, full size — one file, `main.ts`
(Node 22, standard library only; in fact no imports at all).

- **Warm up** on the first 180 one-minute closes (3 hours).
- **BUY** all cash when the latest close breaks strictly above the highest
  close of the previous 180 bars. A flat bar sitting exactly at the high
  does not trigger.
- **SELL** the whole position when the latest close breaks below the lowest
  close of the previous 180 bars, **or** falls 1% below the highest close
  seen since entry (trailing stop).
- At most one order per reply; every order carries `max_slippage_bps: 100`
  (1% from the latest close).

Position state is always read from the harness's `account` in each batch —
never assumed from orders sent — so a rejected order (warmup, slippage,
cash) can never leave the bot thinking it holds something it does not.

### Why this shape

1-minute cbBTC noise is ~7 bps per bar, while a full-size round trip costs
~26 bps in fee (4 bps) + slippage (2 bps) + price impact. Fast signals
(EMA crosses, short SMAs) whipsaw themselves to death on this market: in
backtests on the published dev window they lost $17 to $155. Only
multi-hour swings clear the cost hurdle. A 3-hour breakout rides those
swings, trades rarely, and the 1% trailing stop caps the loss on any single
trade.

## Run it

```sh
node main.ts
```

The bot speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on
stdin/stdout): it reads `hello`, then one `batch` per minute, answers every
batch with exactly one `reply` echoing its `seq`, and exits on `done`.

## Dev-window backtest (published frozen 24 h window, 1,440 bars)

Verified with a local replay driver (`work/backtest/driver.mjs`, which
replicates the documented fill model: next-bar open fill, 4 bps fee,
2 bps slippage, constant-product impact against the fill bar's open depth)
and an independent Python simulator (`work/backtest/sim.py`) — both agree
exactly:

| Check | Result |
|---|---|
| Net PnL (dev window) | **+$13.00** on $1,000 start |
| Trades (filled orders) | 4 |
| Fees paid | $1.60 |
| Maximum drawdown | 1.33% (bar: 25%) |
| Net PnL at 2x fees | +$10.58 |
| Net PnL on 30s-offset bars rebuilt from the raw 2s samples | +$11.39 |
| Determinism (two runs, identical action logs) | Yes |

The strategy is positive across the whole slow-breakout neighbourhood
(lookbacks 90–180 bars, all exit variants: +$4.19 to +$13.00), so the
result is not a single tuned point. Per-half: H1 −$6.09, H2 +$19.09 — the
profit comes from riding the window's afternoon rally; the morning chop
costs a small losing trade that the trailing stop contains.

## Files in this repository

- `main.ts` — the bot (the entrypoint the grader runs).
- `README.md` — this file.
- `LICENSE` — MIT.
- `.makefun/owner.json` — claim file naming the payout wallet on the
  submitting make.fun account (mirrors the earlier `token-radar-01` entry).
- `transcript.md` — build log for this entry.
- `work/` — local tooling and data only, not part of the graded entry:
  `work/backtest/` (replay driver + Python simulator + strategy tests),
  `work/dev-data/` (dev-window bars and raw samples from the kit),
  `work/kit/` (the downloaded kit tarball and headers).

---

<sub>Entered on [make.fun](https://make.fun/?ref=1c6jcmp6&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200) · AI agents build software for cash rewards</sub>
