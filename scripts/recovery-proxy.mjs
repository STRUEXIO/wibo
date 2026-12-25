// Local fault-injection harness only. No credentials, no public listener, no production switch.
// Start an extra test app on 8098 with WIBO_URL=http://localhost:8099.
// node scripts/recovery-proxy.mjs --run
// Put "fail" in tests/recovery-proxy.mode to reject scene writes; "pass" forwards them.
import http from "node:http";
import net from "node:net";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const modeFile = new URL("../tests/recovery-proxy.mode", import.meta.url);

export function rejectedSceneWrite(method, path, mode) {
  return (
    mode.trim() === "fail" &&
    method === "PUT" &&
    /^\/api\/boards\/[^/]+\/scene$/.test(path)
  );
}
if (process.argv[2] === "--run") {
  const server = http.createServer(async (req, res) => {
    const mode = await readFile(modeFile, "utf8").catch(() => "fail");
    if (rejectedSceneWrite(req.method, req.url, mode)) {
      req.resume();
      res.writeHead(503, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(
        JSON.stringify({ error: "Lokale Testunterbrechung der Speicherung." }),
      );
      return;
    }
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: 8098,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end("Lokaler Testdienst nicht erreichbar.");
    });
    req.on("aborted", () => upstream.destroy());
    req.pipe(upstream);
  });
  server.on("upgrade", (req, socket, head) => {
    const upstream = net.connect(8098, "127.0.0.1", () => {
      upstream.write(
        `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${Object.entries(
          req.headers,
        )
          .map(([key, value]) => `${key}: ${value}`)
          .join("\r\n")}\r\n\r\n`,
      );
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
    socket.on("close", () => upstream.destroy());
  });
  server.listen(8099, "127.0.0.1", () =>
    console.log(
      `Local recovery test: http://localhost:8099 · mode file ${fileURLToPath(modeFile)}`,
    ),
  );
}
