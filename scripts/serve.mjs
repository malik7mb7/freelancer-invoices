#!/usr/bin/env node
// A small static server for this folder, for this computer only. Zero dependencies.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { dirname, join, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
// Only the app's own files are served.
const ALLOWED = /^\/(index\.html|app\/[A-Za-z0-9-]+\.js|css\/[A-Za-z0-9-]+\.css)$/;

export function createAppServer(root = ROOT) {
  return createServer(async (req, res) => {
    const path = req.url.split("?")[0].replace(/^\/$/, "/index.html");
    const notFound = () => res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    if ((req.method !== "GET" && req.method !== "HEAD") || !ALLOWED.test(path)) return notFound();
    try {
      const body = await readFile(join(root, path));
      res.writeHead(200, {
        "content-type": `${TYPES[extname(path)]}; charset=utf-8`,
        "x-content-type-options": "nosniff",
        "cache-control": "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      notFound();
    }
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const port = Number(process.env.PORT) || 8080;
  createAppServer().listen(port, "127.0.0.1", () => console.log(`Open http://127.0.0.1:${port}/`));
}
