import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { documentSheet } from "../app/sheet.js";
import { KEYS, t, errorText } from "../app/i18n.js";
import { lineFromForm, lineToForm, checkRequired } from "../app/form.js";
import { reminderText, mailtoLink, calendarFile } from "../app/share.js";
import { createAppServer } from "../scripts/serve.mjs";
import { sampleDoc, fakeDom } from "./helpers.mjs";

const appDir = new URL("../app/", import.meta.url);
// Every script of the app, the vendored arabic-kit files included.
const sources = readdirSync(appDir, { recursive: true })
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => f.endsWith(".js"))
  .map((f) => [f, readFileSync(new URL(f, appDir), "utf8")]);

test("the page is Arabic and right to left, with the total in words", () => {
  const sheet = documentSheet(fakeDom, sampleDoc());
  assert.equal(sheet.attributes.dir, "rtl");
  assert.equal(sheet.attributes.lang, "ar");
  assert.match(sheet.textContent, /فاتورة/);
  assert.match(sheet.textContent, /1,194\.800/);
  assert.match(sheet.textContent, /المبلغ كتابةً: فقط ألف ومائة وأربعة وتسعون ديناراً وثمانمائة فلس لا غير/);
});

test("an English quote has no Arabic words line, and can use Arabic digits", () => {
  const sheet = documentSheet(fakeDom, sampleDoc({ kind: "quote", lang: "en" }));
  assert.equal(sheet.attributes.dir, "ltr");
  assert.match(sheet.textContent, /Quote/);
  assert.match(sheet.textContent, /Valid until/);
  assert.doesNotMatch(sheet.textContent, /فقط/);
  assert.match(documentSheet(fakeDom, sampleDoc({ digits: "arabic" })).textContent, /١٬١٩٤٫٨٠٠/);
});

test("user input becomes text, never elements", () => {
  const doc = sampleDoc({ notes: '<img src=x onerror="alert(1)">' });
  doc.client.name = "<script>alert(1)</script>";
  const sheet = documentSheet(fakeDom, doc);
  assert.equal(sheet.all("script").length, 0);
  assert.equal(sheet.all("img").length, 0);
  assert.ok(sheet.textContent.includes("<script>alert(1)</script>"));
});

test("no source file parses strings as HTML or code, or calls the network", () => {
  const banned = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\//;
  for (const [name, text] of sources) assert.doesNotMatch(text, banned, name);
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(page, /default-src 'none'/);
  assert.match(page, /connect-src 'none'/);
  assert.doesNotMatch(page, /https?:\/\/|<style|<script>| style=| on\w+=/);
});

test("every string used by the app exists in both languages", () => {
  for (const key of KEYS) {
    assert.ok(t("en", key) && t("ar", key), key);
    assert.notEqual(t("ar", key), key);
  }
  const used = sources.flatMap(([, text]) =>
    [...text.matchAll(/(?:\bL|\bbutton|\blink|\bfield|\bfilePicker)\(\s*"([A-Za-z_]+)"/g)].map((m) => m[1]));
  const codes = sources.flatMap(([, text]) => [...text.matchAll(/InputError\("(\w+)"/g)].map((m) => `err_${m[1]}`));
  assert.ok(used.length > 50 && codes.length > 10);
  for (const key of [...used, ...codes]) assert.ok(KEYS.includes(key), key);
  assert.equal(errorText("en", new Error("boom")), "Something went wrong.");
  assert.equal(errorText("en", { code: "duplicateNumber", detail: "{detail}" }), "The number {detail} is already used.");
});

test("editor fields convert to integers and back", () => {
  const line = sampleDoc().lines[1];
  const form = lineToForm(line, "JOD");
  assert.deepEqual(form, { description: "دعم فني", qty: "12.5", price: "15.000", discount: "7.500", taxRate: "16" });
  assert.deepEqual(lineFromForm(form, "JOD"), line);
  assert.throws(() => lineFromForm(form, "XXX"), (e) => e.code === "currency");
  assert.throws(() => lineFromForm({ ...form, price: "1.234" }, "USD"), (e) => e.code === "decimals");
  assert.throws(() => lineFromForm({ ...form, qty: "0" }, "JOD"), (e) => e.code === "qty");
  assert.throws(() => lineFromForm({ ...form, taxRate: "101" }, "JOD"), (e) => e.code === "taxRate");
  assert.throws(() => checkRequired(sampleDoc({ number: " " })), (e) => e.code === "required");
  assert.doesNotThrow(() => checkRequired(sampleDoc()));
});

test("reminder text in both languages", () => {
  const ar = reminderText(sampleDoc(), "2026-03-20");
  assert.match(ar.subject, /INV-2026-0001/);
  assert.match(ar.body, /1,194\.800 JOD/);
  assert.match(ar.body, /عدد أيام التأخير: 5/);
  const en = reminderText(sampleDoc({ lang: "en" }), "2026-03-10");
  assert.match(en.body, /is due on 15\/03\/2026/);
  assert.doesNotMatch(en.body, /overdue/);
});

test("a mail address cannot add headers to the link", () => {
  const message = { subject: "a&b", body: "line1\nline2" };
  const good = mailtoLink("client@example.com", message);
  assert.equal(good, "mailto:client@example.com?subject=a%26b&body=line1%0D%0Aline2");
  assert.match(mailtoLink("x@y.com?bcc=z@evil.com", message), /^mailto:\?subject=/);
  assert.match(mailtoLink("a@b.com&cc=c@d.com", message), /^mailto:\?subject=/);
});

test("the calendar file escapes text and folds long lines", () => {
  const doc = sampleDoc();
  doc.client.name = "شركة; طويلة, جداً \\ ".repeat(8).trim();
  const ics = calendarFile(doc, new Date("2026-03-01T10:20:30.456Z"));
  assert.match(ics, /DTSTAMP:20260301T102030Z\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260315\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20260316\r\n/);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes(String.raw`شركة\; طويلة\, جداً \\ شركة`));
});

test("the local server serves the app and nothing else", async (context) => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (path, options) => fetch(base + path, options).then((r) => [r.status, r.headers.get("content-type")]);
  assert.deepEqual(await get("/"), [200, "text/html; charset=utf-8"]);
  assert.deepEqual(await get("/app/main.js"), [200, "text/javascript; charset=utf-8"]);
  for (const path of ["/package.json", "/app/../package.json", "/app/..%2fpackage.json", "/app/none.js", "/.git/config"]) {
    assert.equal((await get(path))[0], 404, path);
  }
  assert.equal((await get("/", { method: "POST" }))[0], 404);
});

test("the Arabic status of a sent document agrees with the other, feminine statuses", () => {
  assert.equal(t("ar", "sent"), "مرسلة");
  assert.equal(t("ar", "markSent"), "تحديد كمرسلة");
});
