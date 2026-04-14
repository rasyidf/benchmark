const port = Number(Bun.env.PORT || 3000);
const jsonPayload = { ok: true, n: 42, msg: "hello", runtime: "bun" };
const largeJsonPayload = {
  ok: true,
  runtime: "bun",
  values: Array.from({ length: 512 }, (_, i) => ({ id: i, value: `item-${i}` })),
};
const staticFile = Bun.file(new URL("../assets/small.txt", import.meta.url));

function makeStream(count = 1000) {
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < count; i += 1) {
        controller.enqueue("chunk\\n");
      }
      controller.close();
    },
  });
}

Bun.serve({
  port,
  fetch(req: Request) {
    const { pathname } = new URL(req.url);

    if (pathname === "/hello") {
      return new Response("ok", { headers: { "content-type": "text/plain" } });
    }

    if (pathname === "/json") {
      return new Response(JSON.stringify(jsonPayload), {
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname === "/json-large") {
      return new Response(JSON.stringify(largeJsonPayload), {
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname === "/query") {
      const size = Math.max(8, Math.min(2048, Number(new URL(req.url).searchParams.get("size") || "128") || 128));
      return new Response(
        JSON.stringify({ ok: true, runtime: "bun", size, token: "x".repeat(size) }),
        {
          headers: { "content-type": "application/json" },
        },
      );
    }

    if (pathname === "/static") {
      return new Response(staticFile, {
        headers: { "content-type": "text/plain" },
      });
    }

    if (pathname === "/stream") {
      return new Response(makeStream(), {
        headers: { "content-type": "text/plain" },
      });
    }

    return new Response("not found", {
      status: 404,
      headers: { "content-type": "text/plain" },
    });
  },
});

console.log(`READY runtime=bun port=${port}`);
