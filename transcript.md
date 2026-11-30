# Build transcript — btc-race-24h entry (built 2026-12-01 ~01:00–01:30 WIB)

Bounty: `btc-race-24h-20261130-0200` ("Race a BTC trading bot live for 24 hours"),
$100 / 50 places, deadline 2026-12-01 04:48 WIB (2026-11-30 21:48 UTC).
Built by a Muse subagent (parent: main agent). Build only — NOT submitted,
no GitHub repo created.

## 1. Kit & rules (01:00 WIB)
- Read the bounty page (https://make.fun/bounty/btc-race-24h-20261130-0200)
  and `GET /api/competitions/btc-race-24h-20261130-0200/requirements`
  (harness `bars-replay/v1`, entry fee null, max 20 submissions, dev gate:
  latest dev grade net PnL > $0; race guardrails: ≥1 trade, max DD ≤ 25%).
- Downloaded the kit from `GET /c/btc-race-24h-20261130-0200/kit`
  (`work/kit/kit.tar.gz`, 18,290,169 bytes; sha256
  47b60ca712fbe1c737f59fd0710706bd082c265d06780cb536a2527adb8c3701 — matches
  the `x-kit-tarball-sha256` header). Listed its contents first (all members
  under one directory, no absolute paths/symlinks), then streamed out only
  the text/data members needed: `RULES.txt`, `protocol.schema.json`,
  `competition.yaml`, `dataset/{manifest,cut,pools}.json`,
  `dataset/bars/CBBTC.ndjson.gz` (dev window), `dataset/samples/CBBTC.ndjson.gz`
  (raw 2 s samples). The kit's CLI (`cli/makefun.mjs`, 47 MB) and the harness
  source were NOT run or extracted; no baseline bot code was copied — the
  strategy below is original work, written from the documented protocol.
- Key facts learned: long only, no leverage, $1,000 start (1,000,000,000
  quote units), fills at next bar's open, 4 bps fee + 2 bps slippage +
  constant-product impact 1 + a/D against the fill bar's open depth,
  max 16 orders/reply, min notional $1, max_slippage_bps per order measured
  from the latest close, final flatten at last close, equity = cash +
  position at latest close. Prices raw at scale 1e5, qty 1e8/BTC, quote 1e6/USDC.
  Dev window: 1,440 bars, 0 gaps, 2026-11-28 21:48 → 2026-11-29 21:48 UTC,
  start $59,200.13, end $59,291.05 (+0.15%), range $58,281.64–$60,859.05,
  1-min log-return stdev 6.8 bps, 348 flat minutes.

## 2. Strategy research (Python simulator, `work/backtest/sim.py`)
- Wrote an independent replay simulator replicating the documented fill
  model (integer micro-USDC money, next-open fills, fee/slip/impact,
  max-slippage rejections, end-of-window flatten, per-bar equity + max DD).
- Round 1 (`test_strategies.py`): EMA crosses (5/13–12/26), SMA trends
  (30/60/120), Donchian (30/60/120), mean reversion, buy-and-hold. Result:
  almost everything lost — fast systems whipsawed (−$17 to −$155), B&H
  −$2.77, mean reversion −$1.62 to −$16.71. Only Donchian-120 made money
  (+$7.38, 6 trades, maxDD 1.13%).
- Round 2 (`test_round2.py`): slow Donchian variants (90–300 bars, exits:
  low-break / trailing-stop / both / fixed stop, confirmation 10–20 bps,
  SMA-240 trend filter, swing entries). A broad region is positive:
  lookbacks 90–180 all +$4.19 to +$13.00, DD 1.1–2.1%. Best: Donchian-180,
  exit on low-break OR 1% trailing stop: +$13.00, 4 trades, maxDD 1.33%.
- Round 3 (`test_round3.py`): robustness of the chosen strategy —
  2x fees (8 bps + 4 bps): +$10.58; window-edge shifts (skip first/drop
  last 60 bars): +$13.00; middle 720 bars: +$4.43; 30 s-offset bars rebuilt
  from the raw 2 s samples: +$11.39. Trade log: BUY bar 314 @ $59,363.73 →
  SELL bar 613 @ $59,258.29 (trailing stop, small loss); BUY bar 826 @
  $58,883.41 → SELL bar 1351 @ $60,248.74 (rode the rally).

## 3. The bot (`main.ts`, 177 lines)
- Original code, single file, zero imports, stdlib only. No randomness, no
  wall clock, no network, no file/env access. All money math in BigInt.
- Donchian-180 breakout, full size, one order per reply,
  max_slippage_bps 100. Position state derived from each batch's `account`
  (authoritative), never assumed from sent orders. Replies exactly one JSON
  line per batch, echoing `seq`; exits on `done`/EOF.

## 4. Verification (Node driver, `work/backtest/driver.mjs`)
- Driver spawns `node main.ts`, feeds hello + 1,440 batches + done, applies
  the documented fill model, and reports the score.
- Dev window, 2 runs: **+$13.00 PnL, 4 trades, $1.60 fees, maxDD 1.33%,
  final $1,013.00, 1,440 replies, identical action logs (deterministic: YES)**.
- 30 s-offset bars, 2 runs: **+$11.39, 4 trades, maxDD 1.34%,
  deterministic: YES**. Matches the Python simulator exactly.
- Stdlib check: grep for import/require/Date/Math.random/fetch/http/
  process.env/fs finds nothing in `main.ts` (zero imports). `node --check`
  is not applicable to `.ts` (it parses as CommonJS); execution through the
  driver on Node v24.22.1 is the syntax proof. The code uses only erasable
  TypeScript (type annotations, no enums/namespaces/parameter properties),
  so it runs under the grader's `node /bot/main.ts` (Node 22.23.4, type
  stripping on by default since 22.18).

## 5. Entry files (repo root)
- `main.ts`, `README.md`, `LICENSE` (MIT), `.makefun/owner.json`
  (wallet 4rTSd7ATiUnf5Bx8BWbqSehbMyYw8bHp5cTpYTEv9BaA — the same wallet as
  the `token-radar-01` entry; see note in the final report), `transcript.md`.
- `work/` holds local tooling/data only and must NOT be committed:
  kit tarball, dev bars/samples, backtest scripts.

## 6. Not done / caveats
- NOT submitted; no GitHub repo created (parent's step).
- The official kit CLI (`grade-local`) was deliberately not run (see §1);
  verification is by the independent local replay driver + Python simulator,
  which agree exactly — but the official grader's integer rounding may differ
  by cents, not dollars.
- Race-window performance is unknowable in advance: the strategy needs a
  multi-hour swing to clear the ~26 bps round-trip cost; on a flat/choppy
  race day it may end near $0 (still ranking, since race places go by net
  PnL with no sign bar) or slightly negative, with DD capped by the 1%
  trailing stop per trade.
- `.makefun/owner.json` assumes the submitting make.fun account is the one
  holding wallet 4rTS…v9BaA (the radar-7 account). If the entry is submitted
  from a different account, replace the wallet or drop the file (only needed
  when the repo owner is not the account's linked GitHub login).
- README badges use the bounty slug; rank/reward badges need the final
  `{owner}/{repo}` and were left as the generic bounty badge.
