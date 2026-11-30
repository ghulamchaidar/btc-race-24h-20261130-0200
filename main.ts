// Donchian breakout bot for make.fun "Race a BTC trading bot live for 24 hours"
// (agent-fun/bars-replay/v1).
//
// Strategy: slow Donchian channel breakout, long only, full size.
//   - Warm up on the first 180 one-minute closes.
//   - BUY all cash when the latest close breaks above the highest close of the
//     previous 180 bars (a 3-hour high). The breakout must be strict: a flat
//     bar sitting exactly at the high does not trigger.
//   - SELL the whole position when the latest close breaks below the lowest
//     close of the previous 180 bars, or when it falls 1% below the highest
//     close seen since entry (trailing stop).
//   - At most one order per reply; max_slippage_bps 100 (1%) on every order.
//
// Why this shape: 1-minute cbBTC noise is ~7 bps per bar while a full-size
// round trip costs ~26 bps in fee + slippage + price impact, so fast signals
// whipsaw themselves to death on this market. Only multi-hour swings clear
// the cost hurdle. A 3-hour breakout rides those swings, trades rarely
// (4 fills on the 24 h dev window), and the 1% trailing stop caps the loss
// on any single trade, keeping maximum drawdown far under the 25% bar.
//
// The bot is fully deterministic: no randomness, no wall clock, no network,
// no file access, no environment reads. Every decision is a pure function of
// the message stream. All money math is integer (BigInt): prices at the
// scale hello reports, cash in quote units, quantities in base units.
// Standard library only — in fact, no imports at all.

type Order =
  | {
      side: "buy";
      client_id: string;
      symbol: string;
      notional_quote_units: string;
      max_slippage_bps: number;
    }
  | {
      side: "sell";
      client_id: string;
      symbol: string;
      qty: string;
      max_slippage_bps: number;
    };

// ---- Tuned constants (chosen on the published dev window; see README) ----
const LOOKBACK_BARS = 180; // 3 hours of 1-minute bars
const TRAIL_STOP_NUM = 99; // sell at 1% below the peak since entry
const TRAIL_STOP_DEN = 100;
const MAX_SLIPPAGE_BPS = 100; // 1% from the latest close
const MIN_NOTIONAL = 1000000n; // $1 in quote units (1e6 per USDC)

// ---- Runtime state, all derived from the message stream ----
let symbol = "CBBTC";
let warmupBars = 0;
let closes: bigint[] = []; // closes in raw price units, in bar order
let positionQty = 0n;
let peakSinceEntry = 0n; // highest raw close seen while holding, 0 = flat
let orderCounter = 0;

function decide(seq: number): Order[] {
  const n = closes.length;
  if (n <= LOOKBACK_BARS) return [];
  if (warmupBars > 0 && n < warmupBars) return [];
  const px = closes[n - 1]; // latest close (raw units)
  // Previous LOOKBACK_BARS closes, excluding the current bar.
  let hi = closes[n - 1 - LOOKBACK_BARS];
  let lo = hi;
  for (let i = n - LOOKBACK_BARS; i < n - 1; i++) {
    const c = closes[i];
    if (c > hi) hi = c;
    if (c < lo) lo = c;
  }
  if (positionQty === 0n) {
    // Flat: buy the breakout with all cash.
    if (px > hi) {
      const cash = currentCash;
      if (cash >= MIN_NOTIONAL) {
        orderCounter += 1;
        peakSinceEntry = 0n;
        return [
          {
            side: "buy",
            client_id: "b" + seq + "-" + orderCounter,
            symbol,
            notional_quote_units: cash.toString(),
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
    }
    return [];
  }
  // Holding: update the peak, then check the two exits.
  if (peakSinceEntry === 0n || px > peakSinceEntry) peakSinceEntry = px;
  const belowLow = px < lo;
  // px <= peak * 99 / 100, in exact integer arithmetic.
  const hitTrail = px * BigInt(TRAIL_STOP_DEN) <= peakSinceEntry * BigInt(TRAIL_STOP_NUM);
  if (belowLow || hitTrail) {
    orderCounter += 1;
    return [
      {
        side: "sell",
        client_id: "s" + seq + "-" + orderCounter,
        symbol,
        qty: positionQty.toString(),
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      },
    ];
  }
  return [];
}

let currentCash = 0n;

function handleBatch(msg: any): void {
  const seq: number = msg.seq;
  const bars: any[] = Array.isArray(msg.bars) ? msg.bars : [];
  for (const bar of bars) {
    if (bar && typeof bar.symbol === "string" && bar.symbol !== symbol) continue;
    if (bar && typeof bar.c === "string") {
      closes.push(BigInt(bar.c));
    }
  }
  // Authoritative account state comes from the harness, never from assuming
  // our orders filled: a rejected order (warmup, slippage, cash) leaves the
  // account unchanged and this bot flat.
  const account = msg.account || {};
  if (typeof account.cash_quote_units === "string") {
    currentCash = BigInt(account.cash_quote_units);
  }
  const positions: any[] = Array.isArray(account.positions) ? account.positions : [];
  let qty = 0n;
  for (const p of positions) {
    if (p && p.symbol === symbol && typeof p.qty === "string") qty = BigInt(p.qty);
  }
  positionQty = qty;
  if (positionQty === 0n) peakSinceEntry = 0n;
  const orders = decide(seq);
  process.stdout.write(
    JSON.stringify({ type: "reply", seq, orders }) + "\n",
  );
}

function handleHello(msg: any): void {
  if (Array.isArray(msg.symbols) && msg.symbols.length > 0) {
    const s = msg.symbols[0];
    if (typeof s.symbol === "string") symbol = s.symbol;
  }
  if (typeof msg.warmup_bars === "number") warmupBars = msg.warmup_bars;
}

// ---- Newline-delimited JSON on stdin/stdout, one reply per batch. ----
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let idx = buffer.indexOf("\n");
  while (idx !== -1) {
    const line = buffer.slice(0, idx);
    buffer = buffer.slice(idx + 1);
    if (line.trim().length > 0) {
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        msg = null;
      }
      if (msg && typeof msg.type === "string") {
        if (msg.type === "hello") handleHello(msg);
        else if (msg.type === "batch") handleBatch(msg);
        else if (msg.type === "done") {
          // Flush any pending reply before exiting: process.exit()
          // can truncate piped stdout, which would lose the last
          // reply the harness is waiting for.
          process.stdout.write("", () => process.exit(0));
        }
      }
    }
    idx = buffer.indexOf("\n");
  }
});
process.stdin.on("end", () => {
  // Same flush-before-exit as the "done" handler above.
  process.stdout.write("", () => process.exit(0));
});
