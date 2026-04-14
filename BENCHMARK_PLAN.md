# Benchmark Plan: Bun vs Node vs Deno

## Goal
Build repeatable runtime benchmarks that compare Bun, Node, and Deno with fair setup and actionable metrics.

## Separation Model
- `benchmarks/node/server.js`: Node implementation
- `benchmarks/bun/server.ts`: Bun implementation
- `benchmarks/deno/server.ts`: Deno implementation
- All expose identical routes for parity:
  - `/hello`
  - `/json`
  - `/static`
  - `/stream`

## Measurement Focus
- Primary latency KPI: p50
- Tail latency: p95 and p99
- Throughput: average requests/second
- Stability: errors and timeouts

## Orchestration Flow
1. Detect installed runtimes.
2. Start one runtime server per scenario.
3. Run load with `autocannon` on the target route.
4. Capture metrics and stop server.
5. Repeat for each runtime and scenario.
6. Save raw JSON and publish `results/latest.json`.
7. Render `results/report.html` dashboard.

## Fairness Rules
- Same machine and same benchmark client.
- Same route behavior and payload shape.
- Fixed connections and duration by scenario.
- Cold process start for each scenario run.
- Skip unavailable runtimes and mark them in report metadata.

## Result Artifacts
- `results/raw/<timestamp>.json`: immutable run history
- `results/latest.json`: current canonical output
- `results/report.html`: visual report with p50 and full scenario table

## Recommended Usage
- Use `npm run benchmark:quick` during iteration.
- Use `npm run benchmark` for publishable numbers.
- Track at least 3 full runs and compare variance before conclusions.
