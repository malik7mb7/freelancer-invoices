import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { fileURLToPath } from "node:url";
import * as serve from "../scripts/serve.mjs";

const script = fileURLToPath(new URL("../scripts/serve.mjs", import.meta.url));

/** A request with a chosen Host header: [status, body]. */
function get(port, host, path = "/") {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, headers: { host } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve([res.statusCode, body]));
    });
    req.on("error", reject);
    req.end();
  });
}

test("the app has its own default address, not the shared 127.0.0.1:8080", () => {
  assert.equal(serve.DEFAULT_PORT, 8097);
  assert.equal(serve.HOST_NAME, "freelancer-invoices.localhost");
});

test("only the app's own name or 127.0.0.1 on its port is accepted as Host", async (context) => {
  const server = serve.createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => server.close());
  const { port } = server.address();
  assert.equal((await get(port, `freelancer-invoices.localhost:${port}`))[0], 200);
  assert.equal((await get(port, `127.0.0.1:${port}`))[0], 200);
  for (const host of [`localhost:${port}`, "evil.example", `freelancer-invoices.localhost:${port + 1}`, `127.0.0.1:8080`]) {
    const [status, body] = await get(port, host);
    assert.equal(status, 421, host);
    assert.equal(body, `Open http://freelancer-invoices.localhost:${port}/\n`);
  }
});

test("a busy port ends with one plain line and exit code 1, not a stack trace", async (context) => {
  const busy = createServer();
  await new Promise((resolve) => busy.listen(0, "127.0.0.1", resolve));
  context.after(() => busy.close());
  const { port } = busy.address();
  const child = spawn(process.execPath, [script], { env: { ...process.env, PORT: String(port) } });
  context.after(() => child.exitCode === null && child.kill());
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, 1);
  assert.equal(stderr, `Port ${port} is in use. Set the PORT variable to another number.\n`);
});

test("the vendored arabic-kit modules are served", async (context) => {
  const server = serve.createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => server.close());
  const { port } = server.address();
  for (const name of ["text", "words", "currencies"]) {
    assert.equal((await get(port, `127.0.0.1:${port}`, `/app/vendor/arabic-kit/${name}.js`))[0], 200, name);
  }
  assert.equal((await get(port, `127.0.0.1:${port}`, "/app/vendor/arabic-kit/README.md"))[0], 404);
});
