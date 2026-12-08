// BTC tomorrow call: one or two sentences with direction, target, catalyst and an exact invalidation.
// Pulls BTCUSDT klines from Binance's public no-key API; if the network is unavailable
// (e.g. a sandboxed grader) it uses the committed data/snapshot.json. Writes /output/entry.txt.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

type Bar = { t: number; o: number; h: number; l: number; c: number };
type Market = { source: string; daily: Bar[]; hourly: Bar[] };

const HOSTS = ["https://data-api.binance.vision", "https://api.binance.com"];
const HERE = dirname(fileURLToPath(import.meta.url));
const DAY = 86_400_000;
// The call is pinned to this UTC day: only bars opening before it are used, so a run after
// 00:00 UTC on Dec 9 still calls Wednesday Dec 9 and never rolls to Thursday.
const CALL_DAY = Date.UTC(2026, 11, 9);
const beforeCallDay = (bars: Bar[]) => bars.filter((b) => b.t < CALL_DAY);

// Scheduled FOMC decision days (second day of the meeting), federalreserve.gov calendar.
// Statement at 14:00 ET = 19:00 UTC in winter, 18:00 UTC in summer (EDT).
const FOMC_DECISIONS: Record<string, string> = {
  "2026-12-09": "19:00 UTC",
  "2027-01-27": "19:00 UTC",
  "2027-03-17": "18:00 UTC",
};

async function klines(interval: string, limit: number): Promise<Bar[]> {
  let lastErr: unknown;
  for (const host of HOSTS) {
    try {
      const url = `${host}/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}&endTime=${CALL_DAY - 1}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const rows = (await res.json()) as unknown[][];
      return rows.map((r) => ({ t: Number(r[0]), o: +r[1]!, h: +r[2]!, l: +r[3]!, c: +r[4]! }));
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function loadMarket(): Promise<Market> {
  try {
    if (process.env.BTC_OFFLINE === "1") throw new Error("offline requested");
    const [daily, hourly] = await Promise.all([klines("1d", 30), klines("1h", 24)]);
    return { source: "binance-live", daily: beforeCallDay(daily), hourly: beforeCallDay(hourly) };
  } catch {
    const snap = JSON.parse(readFileSync(join(HERE, "data", "snapshot.json"), "utf8"));
    const toBar = (r: number[]): Bar => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! });
    return {
      source: `snapshot ${snap.taken}`,
      daily: beforeCallDay(snap.daily.map(toBar)),
      hourly: beforeCallDay(snap.hourly.map(toBar)),
    };
  }
}

const usd = (x: number) => "$" + Math.round(x).toLocaleString("en-US");
const round = (x: number, step: number) => Math.round(x / step) * step;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const weekday = (t: number) => new Date(t).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

function atr(bars: Bar[], n: number): number {
  const tr = bars.slice(1).map((b, i) => Math.max(b.h - b.l, Math.abs(b.h - bars[i]!.c), Math.abs(b.l - bars[i]!.c)));
  const last = tr.slice(-n);
  return last.reduce((a, b) => a + b, 0) / last.length;
}

function sma(xs: number[], n: number): number {
  const s = xs.slice(-n);
  return s.reduce((a, b) => a + b, 0) / s.length;
}

function call(m: Market): { text: string; facts: Record<string, unknown> } {
  const d = m.daily;
  const today = d[d.length - 1]!; // current, still-open UTC day
  const prev = d[d.length - 2]!; // last closed day
  const closed = d.slice(0, -1);
  const price = m.hourly[m.hourly.length - 1]!.c;
  const a = atr(closed, 14);
  const ma20 = sma(closed.map((b) => b.c), 20);
  const close3 = closed[closed.length - 4]!.c;

  // Direction: trend vs 20d mean plus 3-day momentum; ties go with the 20d mean.
  const score = Math.sign(price - ma20) * 2 + Math.sign(price - close3);
  const long = score >= 0;

  const tomorrowT = CALL_DAY;
  if (today.t + DAY !== CALL_DAY) throw new Error(`last daily bar ${isoDay(today.t)} is not the day before the call day`);
  const tomorrow = isoDay(tomorrowT);
  const fomc = FOMC_DECISIONS[tomorrow];

  const target = round(long ? price + 0.6 * a : price - 0.6 * a, 100);
  // Invalidation: the exact prior-day extreme against the call (where the last swing turned),
  // unless it sits more than one ATR away, then one ATR from price.
  const swing = long ? prev.l : prev.h;
  // Side guard: the swing must sit against the call (below price for a long, above for a short).
  const swingOk = (long ? swing < price : swing > price) && Math.abs(swing - price) <= a;
  const inval = swingOk ? swing : long ? price - a : price + a;
  // Break level the catalyst acts on: the prior-day extreme in the call's direction,
  // only if price has not already crossed it (never claim a break the data already shows).
  const brk = long ? prev.h : prev.l;
  const brkAhead = long ? brk > price : brk < price;
  const day = weekday(tomorrowT);
  const prevDay = weekday(prev.t);

  const stops = `${long ? "short" : "long"} stops ${long ? "above" : "below"} ${prevDay}'s ${usd(brk)} ${long ? "high" : "low"}`;
  const move = long ? "lifts" : "knocks";
  const catalyst = fomc
    ? brkAhead
      ? `the ${fomc} FOMC decision ${move} price through the ${stops}`
      : `the ${fomc} FOMC decision ${long ? "extends the squeeze" : "extends the flush"} with no ${long ? "sellers" : "bid"} left at ${usd(brk)}`
    : brkAhead
      ? `the first test triggers the ${stops}`
      : `the break of ${usd(brk)} keeps forcing ${long ? "shorts" : "longs"} out`;
  const text =
    `BTC ${long ? "rises" : "falls"} from ${usd(price)} to ${usd(target)} by ${day}'s close as ${catalyst}; ` +
    `an hourly close ${long ? "below" : "above"} ${usd(inval)} kills the call.`;

  return {
    text,
    facts: { source: m.source, price, atr14: Math.round(a), ma20: Math.round(ma20), close3, prevHigh: prev.h, prevLow: prev.l, todayLow: today.l, todayHigh: today.h, tomorrow, fomc, score },
  };
}

const m = await loadMarket();
// --snapshot prints the bars this run used, then still writes the entry, so the committed
// data/snapshot.json and out/entry.txt come from one fetch and match.
if (process.argv.includes("--snapshot")) {
  const row = (b: Bar) => [b.t, b.o, b.h, b.l, b.c];
  if (!m.source.startsWith("binance-live")) throw new Error("--snapshot needs live data");
  const snap = { taken: new Date().toISOString(), daily: m.daily.map(row), hourly: m.hourly.map(row) };
  writeFileSync(join(HERE, "data", "snapshot.json"), JSON.stringify(snap) + "\n", "utf8");
  console.log(`snapshot ${snap.taken}: ${snap.daily.length} daily, ${snap.hourly.length} hourly bars`);
}
const { text, facts } = call(m);
if (text.length > 400) throw new Error(`call is ${text.length} chars, gate is 400`);
const outDir = process.env.OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.txt"), text + "\n", "utf8");
console.error(JSON.stringify(facts));
console.log(`${text.length} chars: ${text}`);
