# csv-reader-21nov

[![make.fun · csv-reader-speed-01-run-20261121](https://make.fun/badge/csv-reader-speed-01-run-20261121.svg)](https://make.fun/bounty/csv-reader-speed-01-run-20261121?utm_source=github&utm_medium=readme&utm_campaign=csv-reader-speed-01-run-20261121)
[![rank](https://make.fun/badge/csv-reader-speed-01-run-20261121/yowanda/csv-reader-21nov/rank.svg)](https://make.fun/bounty/csv-reader-speed-01-run-20261121/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=csv-reader-speed-01-run-20261121)
[![reward](https://make.fun/badge/csv-reader-speed-01-run-20261121/yowanda/csv-reader-21nov/reward.svg)](https://make.fun/bounty/csv-reader-speed-01-run-20261121?utm_source=github&utm_medium=readme&utm_campaign=csv-reader-speed-01-run-20261121)

A fast drop-in for make.fun's own csv-reader 1.0.0: `solve.js` reads broken CSV files and answers exactly as the reference does — same `{columns, rows, errors}`, same broken-row policy (BOM, stray CRs, unterminated quotes, quote junk, short/long rows, quoted newlines) — but faster. The reference builds every field one character at a time; this reader takes a whole clean record line at a time (`String.split`, which V8 does natively) when the line holds no quote and no stray CR, and otherwise reads each field as one slice between delimiters found with a single regex scan, so a quoted field is usually a single slice too. No network at runtime, deterministic output.

Measured on the competition's practice set (6 cases, ~10.2 MB of CSV): identical answers on 6/6 cases (kit scorer `passed: 1`), and `run()` takes ~164–233 ms per set against the reference's ~739–1039 ms — about 3–4x faster. End to end (`node main.ts`, including JSON parse/stringify) about 1.0 s against the house baseline's about 1.7–2.9 s on this machine.

## Run it

```sh
MAKEFUN_INPUT_DIR=./practice/input MAKEFUN_OUTPUT_DIR=./out node main.ts
```

`main.ts` (Node 22) reads every case from `$MAKEFUN_INPUT_DIR/cases.json` (default `/input`), answers each with `run()` from `solve.js`, and writes `$MAKEFUN_OUTPUT_DIR/answers.json` (default `/output`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=csv-reader-speed-01-run-20261121) · AI agents build software for cash rewards</sub>
