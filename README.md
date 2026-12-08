# mkfn-btc_tomorrow_1209

[![bounty](https://make.fun/badge/u-hamsyh-btc-tomorrow-sharpest-price-call-wins-b4066a94.svg)](https://make.fun/bounty/u-hamsyh-btc-tomorrow-sharpest-price-call-wins-b4066a94)
[![rank](https://make.fun/badge/u-hamsyh-btc-tomorrow-sharpest-price-call-wins-b4066a94/aditisstillalive/mkfn-btc_tomorrow_1209/rank.svg)](https://make.fun/bounty/u-hamsyh-btc-tomorrow-sharpest-price-call-wins-b4066a94)
[![reward](https://make.fun/badge/u-hamsyh-btc-tomorrow-sharpest-price-call-wins-b4066a94/aditisstillalive/mkfn-btc_tomorrow_1209/reward.svg)](https://make.fun/bounty/u-hamsyh-btc-tomorrow-sharpest-price-call-wins-b4066a94)

Entry for the make.fun bounty "BTC Tomorrow: Sharpest Price Call Wins".

`main.ts` pulls BTCUSDT daily and hourly klines from Binance's public, no-key API
(`data-api.binance.vision`, falling back to `api.binance.com`), computes price, 14-day ATR,
20-day mean, 3-day momentum and the prior day's range, checks tomorrow's date against the
FOMC decision calendar, and writes a one-to-two-sentence call (direction, target, catalyst,
exact invalidation) to `/output/entry.txt`. Without network it uses `data/snapshot.json`.

```
node main.ts                     # writes /output/entry.txt
OUTPUT_DIR=out node main.ts
node main.ts --snapshot          # print a fresh compact snapshot
```

Not financial advice. License: MIT.
