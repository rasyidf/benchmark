# Runtime Benchmark Suite (Bun vs Node vs Deno)

This workspace includes a practical benchmark plan, separated runtime servers, automated orchestration, and an HTML visualization report.

## What is included
- Runtime separation:
  - `benchmarks/node/server.js`
  - `benchmarks/bun/server.ts`
  - `benchmarks/deno/server.ts`
- Scenarios:
  - `hello` (`/hello`)
  - `json-small` (`/json`)
  - `json-large` (`/json-large`)
  - `static` (`/static`)
  - `stream` (`/stream`)
  - `query-params` (`/query?size=128`)
- Orchestration:
  - `scripts/run-benchmarks.mjs`
- Visualization:
  - `scripts/generate-report.mjs`
  - generated at `results/report.html`

## Runtime configuration
- Node benchmark files are managed through `jsconfig.json`.
- Bun benchmark files are managed through `benchmarks/bun/tsconfig.json` with `@types/bun`.
- Deno benchmark files are managed through `benchmarks/deno/tsconfig.json` and `benchmarks/deno/deno.json` with `@types/deno`.

## Metrics captured
- p50 latency (primary)
- p95 latency
- p99 latency
- average requests/sec
- average bytes/sec
- errors and timeouts

## Prerequisites
- Node.js 18+
- Optional: Bun, Deno (runner auto-detects and skips missing runtimes)

## Install
```bash
npm install
```

## Run benchmarks
Quick smoke run:
```bash
npm run benchmark:quick
```

Full run:
```bash
npm run benchmark
```

Generate report only from latest JSON:
```bash
npm run report
```

## Output files
- `results/raw/<timestamp>.json`
- `results/latest.json`
- `results/report.html`

## Notes
- Each scenario starts from a fresh runtime process to keep comparisons fair.
- p50 is prioritized in charts while p95/p99 remain visible in the stats table.
- For stable conclusions, run full mode multiple times and compare spread.
