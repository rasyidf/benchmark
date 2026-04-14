import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import readline from "node:readline";
import autocannon from "autocannon";
import { generateReport } from "./generate-report.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const resultDir = path.join(rootDir, "results");
const rawDir = path.join(resultDir, "raw");
const latestPath = path.join(resultDir, "latest.json");
const reportPath = path.join(resultDir, "report.html");

const quickMode = process.argv.includes("--quick");

const scenarioDefaults = {
  duration: quickMode ? 5 : 12,
  connections: quickMode ? 25 : 100,
  pipelining: 1,
};

const heavyScenarioDefaults = {
  duration: quickMode ? 5 : 12,
  connections: quickMode ? 15 : 50,
  pipelining: 1,
};

const scenarios = [
  {
    id: "hello",
    path: "/hello",
    ...scenarioDefaults,
  },
  {
    id: "json-small",
    path: "/json",
    ...scenarioDefaults,
  },
  {
    id: "static",
    path: "/static",
    ...scenarioDefaults,
  },
  {
    id: "stream",
    path: "/stream",
    duration: quickMode ? 5 : 15,
    connections: quickMode ? 15 : 60,
    pipelining: 1,
  },
  {
    id: "json-large",
    path: "/json-large",
    ...heavyScenarioDefaults,
  },
  {
    id: "query-params",
    path: "/query?size=128",
    ...scenarioDefaults,
  },
];

const runtimes = [
  {
    id: "node",
    check: { cmd: "node", args: ["--version"] },
    cmd: "node",
    args: ["benchmarks/node/server.js"],
  },
  {
    id: "bun",
    check: { cmd: "bun", args: ["--version"] },
    cmd: "bun",
    args: ["benchmarks/bun/server.ts"],
  },
  {
    id: "deno",
    check: { cmd: "deno", args: ["--version"] },
    cmd: "deno",
    args: ["run", "--allow-net", "--allow-read", "--allow-env", "benchmarks/deno/server.ts"],
  },
];

async function commandExists(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "ignore" });

    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      resolve(false);
    }, 5000);

    child.on("error", () => {
      clearTimeout(timeout);
      resolve(false);
    });

    child.on("exit", (code) => {
      clearTimeout(timeout);
      resolve(code === 0);
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs = 12000) {
  const started = Date.now();

  while (Date.now() - started <= timeoutMs) {
    const ok = await new Promise((resolve) => {
      const req = http.request(url, { method: "GET", timeout: 1000 }, (res) => {
        res.resume();
        resolve(res.statusCode && res.statusCode < 500);
      });

      req.on("error", () => resolve(false));
      req.on("timeout", () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    });

    if (ok) return;
    await wait(200);
  }

  throw new Error(`Timeout waiting for server at ${url}`);
}

function killProcess(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) {
      resolve();
      return;
    }

    child.once("exit", () => resolve());
    child.kill("SIGTERM");

    setTimeout(() => {
      if (!child.killed) {
        child.kill("SIGKILL");
      }
    }, 2000);
  });
}

function getPercentile(stat, target) {
  if (!stat) return null;

  const points = Object.entries(stat)
    .filter(([key, value]) => key.startsWith("p") && typeof value === "number")
    .map(([key, value]) => {
      const numeric = Number(key.slice(1).replace("_", "."));
      return { p: numeric, value };
    })
    .filter((item) => Number.isFinite(item.p))
    .sort((a, b) => a.p - b.p);

  if (!points.length) return null;

  for (const point of points) {
    if (point.p === target) return point.value;
  }

  const lower = [...points].reverse().find((item) => item.p < target);
  const upper = points.find((item) => item.p > target);

  if (!lower) return upper?.value ?? null;
  if (!upper) return lower.value;

  const ratio = (target - lower.p) / (upper.p - lower.p);
  return Number((lower.value + ratio * (upper.value - lower.value)).toFixed(3));
}

async function runAutocannon(options) {
  return new Promise((resolve, reject) => {
    autocannon(options, (err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(result);
    });
  });
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function createProgress(totalSteps) {
  const spinnerFrames = ["-", "\\", "|", "/"];
  const isInteractive = Boolean(process.stdout.isTTY);
  const state = {
    runtime: "-",
    scenario: "-",
    phase: "initializing",
    completed: 0,
    startedAt: Date.now(),
    stepStartedAt: Date.now(),
  };

  let frameIndex = 0;
  let timer = null;
  let lastLogged = "";

  function buildLine() {
    const runElapsed = formatDuration(Date.now() - state.startedAt);
    const stepElapsed = formatDuration(Date.now() - state.stepStartedAt);
    const frame = spinnerFrames[frameIndex % spinnerFrames.length];
    return `${frame} ${state.phase} ${state.runtime}/${state.scenario} [${state.completed}/${totalSteps}] run ${runElapsed} step ${stepElapsed}`;
  }

  function render() {
    if (isInteractive) {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      process.stdout.write(buildLine());
      return;
    }

    const line = buildLine();
    if (line !== lastLogged) {
      console.log(line);
      lastLogged = line;
    }
  }

  return {
    start() {
      render();
      if (!isInteractive) return;
      timer = setInterval(() => {
        frameIndex += 1;
        render();
      }, 120);
    },
    update({ runtime, scenario, phase }) {
      if (runtime) state.runtime = runtime;
      if (scenario) state.scenario = scenario;
      if (phase) state.phase = phase;
      state.stepStartedAt = Date.now();
      render();
    },
    completeStep() {
      state.completed += 1;
      state.stepStartedAt = Date.now();
      render();
    },
    stop(message) {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }

      if (isInteractive) {
        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);
      }

      if (message) {
        console.log(message);
      }
    },
  };
}

async function run() {
  await fs.mkdir(rawDir, { recursive: true });

  const availableRuntimes = [];
  for (const runtime of runtimes) {
    const ok = await commandExists(runtime.check.cmd, runtime.check.args);
    if (ok) availableRuntimes.push(runtime);
  }

  if (!availableRuntimes.length) {
    throw new Error("No runtimes available. Install at least one of: node, bun, deno.");
  }

  const timestamp = new Date().toISOString();
  const timestampSlug = timestamp.replace(/[:.]/g, "-");

  const output = {
    generatedAt: timestamp,
    mode: quickMode ? "quick" : "full",
    scenarios,
    skippedRuntimes: runtimes.filter((r) => !availableRuntimes.find((a) => a.id === r.id)).map((r) => r.id),
    results: [],
  };

  const totalSteps = availableRuntimes.length * scenarios.length;
  const progress = createProgress(totalSteps);
  progress.start();

  for (const runtime of availableRuntimes) {
    const portBase = 3100 + output.results.length * 100;
    const runtimeResult = { runtime: runtime.id, scenarios: [] };

    for (let i = 0; i < scenarios.length; i += 1) {
      const scenario = scenarios[i];
      progress.update({ runtime: runtime.id, scenario: scenario.id, phase: "starting" });
      const port = portBase + i;
      const baseUrl = `http://127.0.0.1:${port}`;
      const targetUrl = `${baseUrl}${scenario.path}`;

      const server = spawn(runtime.cmd, runtime.args, {
        cwd: rootDir,
        env: { ...process.env, PORT: String(port) },
        stdio: ["ignore", "pipe", "pipe"],
      });

      let stderr = "";
      server.stderr.on("data", (chunk) => {
        stderr += String(chunk);
      });

      try {
        progress.update({ phase: "warming" });
        await waitForHttp(`${baseUrl}/hello`);

        progress.update({ phase: "benchmarking" });
        const started = Date.now();
        const result = await runAutocannon({
          url: targetUrl,
          method: "GET",
          connections: scenario.connections,
          pipelining: scenario.pipelining,
          duration: scenario.duration,
        });

        const elapsedMs = Date.now() - started;
        const p50 = getPercentile(result.latency, 50);
        const p95 = getPercentile(result.latency, 95);
        const p99 = getPercentile(result.latency, 99);

        runtimeResult.scenarios.push({
          scenario: scenario.id,
          path: scenario.path,
          elapsedMs,
          requests: result.requests,
          throughput: result.throughput,
          latency: result.latency,
          errors: result.errors,
          timeouts: result.timeouts,
          p50,
          p95,
          p99,
        });
      } catch (error) {
        runtimeResult.scenarios.push({
          scenario: scenario.id,
          path: scenario.path,
          failed: true,
          error: error instanceof Error ? error.message : String(error),
          stderr,
        });
      } finally {
        await killProcess(server);
        progress.completeStep();
      }
    }

    output.results.push(runtimeResult);
  }

  progress.stop("Benchmarks finished.");

  const rawPath = path.join(rawDir, `${timestampSlug}.json`);
  const serialized = `${JSON.stringify(output, null, 2)}\n`;
  await fs.writeFile(rawPath, serialized, "utf8");
  await fs.writeFile(latestPath, serialized, "utf8");

  await generateReport(output, reportPath);

  console.log(`Benchmark complete: ${path.relative(rootDir, rawPath)}`);
  console.log(`Latest JSON: ${path.relative(rootDir, latestPath)}`);
  console.log(`HTML report: ${path.relative(rootDir, reportPath)}`);
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
