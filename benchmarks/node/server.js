import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT || 3000);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const staticPath = path.resolve(__dirname, "../assets/small.txt");
const jsonPayload = { ok: true, n: 42, msg: "hello", runtime: "node" };
const largeJsonPayload = {
  ok: true,
  runtime: "node",
  values: Array.from({ length: 512 }, (_, i) => ({ id: i, value: `item-${i}` })),
};
const staticBody = fs.readFileSync(staticPath, "utf8");

function streamChunks(res, count = 1000) {
  let i = 0;
  const write = () => {
    while (i < count) {
      const canContinue = res.write("chunk\\n");
      i += 1;
      if (!canContinue) {
        res.once("drain", write);
        return;
      }
    }
    res.end();
  };

  write();
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/hello") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }

  if (url.pathname === "/json") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(jsonPayload));
    return;
  }

  if (url.pathname === "/json-large") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(largeJsonPayload));
    return;
  }

  if (url.pathname === "/query") {
    const size = Math.max(8, Math.min(2048, Number(url.searchParams.get("size") || "128") || 128));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, runtime: "node", size, token: "x".repeat(size) }));
    return;
  }

  if (url.pathname === "/static") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(staticBody);
    return;
  }

  if (url.pathname === "/stream") {
    res.writeHead(200, {
      "content-type": "text/plain",
      "transfer-encoding": "chunked",
    });
    streamChunks(res);
    return;
  }

  res.writeHead(404, { "content-type": "text/plain" });
  res.end("not found");
});

server.keepAliveTimeout = 5000;
server.headersTimeout = 6000;

server.listen(port, () => {
  console.log(`READY runtime=node port=${port}`);
});
