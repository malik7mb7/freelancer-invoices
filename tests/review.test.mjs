// Regression tests for problems found in review.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STORAGE_KEY, MAX_FILE_BYTES, MAX_STORED_CHARS, createStore, defaultState, parseBackup, mergeStates, putDocument,
  validateDocument, applyEdit, applySettings, exportBackup, removePayment, importMerge,
} from "../app/store.js";
import { statusOf, nextNumber, invoicesFromQuote, quoteToInvoice } from "../app/model.js";
import { parseDecimal, readBack } from "../app/money.js";
import { documentSheet } from "../app/sheet.js";
import { mailtoLink, reminderText } from "../app/share.js";
import { sampleDoc, sampleState, memoryStorage, fakeDom } from "./helpers.mjs";

const code = (c) => (e) => e.code === c;
const pay = (id, amount = 1000, date = "2026-03-02") => ({ id, date, amount });
const LATER = "2026-04-01T00:00:00.000Z";
const edit = (state, draft, extra = {}) => applyEdit(state, draft, { isNew: false, base: draft.updatedAt, ...extra });

test("the currency of a document with payments cannot change", () => {
  const state = sampleState(sampleDoc({ payments: [pay("p1")] }));
  assert.throws(() => edit(state, sampleDoc({ currency: "USD" })), code("currencyLocked"));
  assert.throws(() => edit(state, sampleDoc({ currency: "USD" }), { overwrite: true }), code("currencyLocked"));
  assert.equal(state.documents[0].currency, "JOD");
  assert.equal(edit(sampleState(sampleDoc()), sampleDoc({ currency: "USD" })).currency, "USD");
});

test("a large exported backup can be imported again", () => {
  // Arabic text: more bytes than characters, and more than the stored-data limit in bytes.
  const note = "ا".repeat(2000);
  const documents = Array.from({ length: 1400 }, (_, i) => sampleDoc({ id: `d${i}`, number: `N${i}`, notes: note }));
  const store = createStore(memoryStorage());
  store.replace(sampleState(...documents));
  let file;
  exportBackup(store, "2026-04-01", (name, content) => (file = content));
  assert.ok(file.length <= MAX_STORED_CHARS);
  assert.ok(Buffer.byteLength(file) > MAX_STORED_CHARS && Buffer.byteLength(file) < MAX_FILE_BYTES);
  assert.ok(!file.includes("\n  "), "the file is not indented");
  assert.equal(parseBackup(file).documents.length, 1400);
  assert.equal(parseBackup(JSON.stringify(JSON.parse(file), null, 2)).documents.length, 1400);
});

test("a thousands group cannot start with zero", () => {
  for (const bad of ["0,500", "00,500", "012,500", "٠٬٥٠٠"]) assert.throws(() => parseDecimal(bad, 3), code("number"), bad);
  assert.equal(parseDecimal("1,500", 3), 1500000);
  assert.equal(parseDecimal("0500", 0), 500);
  assert.equal(readBack("1,500", "JOD"), "1,500.000");
  assert.equal(readBack("١٬٥٠٠", "USD"), "1,500.00");
  assert.equal(readBack("1500", "JOD"), "");
  assert.equal(readBack("0,500", "JOD"), "");
});

test("merging keeps the payments of both copies and counts what changes", () => {
  const mine = sampleState(sampleDoc({ payments: [pay("here")], reminders: ["2026-03-20"] }));
  const newer = sampleState(sampleDoc({ updatedAt: LATER, notes: "new", payments: [pay("there", 2000)] }));
  const merged = mergeStates(mine, newer);
  assert.deepEqual(merged.report, { added: 0, updated: 1, renamed: 0, payments: 1, conflicts: 0 });
  assert.deepEqual(merged.state.documents[0].payments.map((p) => p.id), ["there", "here"]);
  assert.deepEqual(merged.state.documents[0].reminders, ["2026-03-20"]);
  assert.equal(merged.state.documents[0].notes, "new");
  // An older file still brings its payment, and does not undo newer edits.
  const older = mergeStates(newer, mine);
  assert.equal(older.state.documents[0].notes, "new");
  assert.equal(older.report.payments, 1);
  // The same file again changes nothing.
  assert.equal(mergeStates(merged.state, newer).report.updated, 0);
});

test("copies that cannot be combined are left alone", () => {
  const mine = sampleState(sampleDoc({ payments: [pay("here")] }));
  for (const theirs of [
    sampleDoc({ updatedAt: LATER, currency: "USD" }),
    sampleDoc({ updatedAt: LATER, status: "cancelled" }),
    sampleDoc({ updatedAt: LATER, payments: [pay("there", 1194800)] }),
  ]) {
    const merged = mergeStates(mine, sampleState(theirs));
    assert.equal(merged.report.conflicts, 1);
    assert.equal(merged.report.updated, 0);
    assert.deepEqual(merged.state.documents, mine.documents);
  }
});

test("merging keeps settings that were filled in, even without a name", () => {
  const theirs = sampleState();
  theirs.settings.seller.name = "Someone";
  theirs.settings.paymentDetails = "their bank";
  const mine = sampleState();
  mine.settings.paymentDetails = "my bank";
  assert.equal(mergeStates(mine, theirs).state.settings.paymentDetails, "my bank");
  assert.equal(mergeStates(defaultState("en"), theirs).state.settings.paymentDetails, "their bank");
});

test("a change made elsewhere is not overwritten silently", () => {
  const state = sampleState(sampleDoc({ updatedAt: LATER, notes: "other tab" }));
  const draft = sampleDoc({ notes: "this tab" });
  assert.throws(() => edit(state, draft), code("changed"));
  assert.equal(state.documents[0].notes, "other tab");
  assert.equal(edit(state, draft, { overwrite: true }).notes, "this tab");
  assert.throws(() => edit(sampleState(), draft), code("deleted"));
});

test("settings changed elsewhere are not overwritten silently", () => {
  const state = sampleState();
  const base = structuredClone(state.settings);
  const typed = { ...structuredClone(base), paymentDetails: "typed here" };
  state.settings.uiLang = "en"; // switching the interface language is not a change of the form
  applySettings(state, typed, base);
  assert.equal(state.settings.paymentDetails, "typed here");
  assert.equal(state.settings.uiLang, "en");
  assert.throws(() => applySettings(state, base, base), code("changed"));
  applySettings(state, base, base, true);
  assert.equal(state.settings.paymentDetails, "");
});

test("a payment is removed by its id", () => {
  const doc = sampleDoc({ payments: [pay("a"), pay("b")] });
  removePayment(doc, "b");
  removePayment(doc, "gone");
  assert.deepEqual(doc.payments.map((p) => p.id), ["a"]);
  assert.throws(() => validateDocument(sampleDoc({ payments: [pay("a"), pay("a")] })), code("invalidData"));
});

test("the screen keeps typed settings and removes payments by id", () => {
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  assert.match(main, /if \(!settingsForm \|\| !dirty\) settingsForm = newSettingsForm\(\)/);
  assert.match(main, /removePayment\(d, p\.id\)/);
  assert.doesNotMatch(main, /splice\(i, 1\)\)/);
});

test("export saves the file before it records the backup", () => {
  const store = createStore(memoryStorage());
  store.update((s) => putDocument(s, sampleDoc()));
  assert.throws(() => exportBackup(store, "2026-04-01", () => {
    throw new Error("blocked");
  }), /blocked/);
  assert.equal(store.load().lastExport, "");
  // A full storage must not stop the download.
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(sampleState(sampleDoc())) });
  storage.setItem = () => {
    throw new Error("full");
  };
  let name;
  assert.throws(() => exportBackup(createStore(storage), "2026-04-01", (n) => (name = n)), code("storageFull"));
  assert.equal(name, "freelancer-invoices-2026-04-01.json");
});

test("a draft or cancelled document is marked on paper", () => {
  const marks = (extra) => documentSheet(fakeDom, sampleDoc(extra)).all("p").filter((p) => p.attributes.class === "mark");
  assert.equal(marks({ status: "draft" })[0].textContent, "مسودة");
  assert.equal(marks({ status: "cancelled", lang: "en" })[0].textContent, "Cancelled");
  assert.equal(marks({}).length, 0);
  assert.doesNotMatch(marks({ status: "draft" })[0].attributes.class, /no-print/);
});

test("half of a surrogate pair is removed, whole pairs stay", () => {
  const doc = sampleDoc();
  doc.client.name = "a\uD800b 😀 \uDC00";
  const clean = validateDocument(doc);
  assert.equal(clean.client.name, "ab 😀");
  assert.doesNotThrow(() => mailtoLink("a@b.com", { subject: clean.client.name, body: "" }));
});

test("numbering goes on after a very large number", () => {
  const state = sampleState(sampleDoc({ number: "INV-2026-999999999" }), sampleDoc({ id: "b", number: "INV-2026-999999" }));
  assert.equal(nextNumber(state, "invoice", "2026-01-01"), "INV-2026-1000000");
  state.documents.push(sampleDoc({ id: "c", number: "INV-2026-1000000" }));
  assert.equal(nextNumber(state, "invoice", "2026-01-01"), "INV-2026-1000001");
});

test("an invoice with a zero total is neither paid nor overdue", () => {
  const doc = sampleDoc({ lines: [{ description: "free", qty: 1000, price: 0, discount: 0, taxRate: 0 }] });
  assert.equal(statusOf(doc, "2027-01-01"), "sent");
});

test("an invoice follows its quote when the quote gets another number", () => {
  const mine = sampleState(sampleDoc({ id: "q0", kind: "quote", number: "QUO-2026-0001" }));
  const theirs = sampleState(
    sampleDoc({ id: "i1", quoteNumber: "QUO-2026-0001" }),
    sampleDoc({ id: "q1", kind: "quote", number: "QUO-2026-0001" }));
  const { state, report } = mergeStates(mine, theirs);
  assert.equal(report.renamed, 1);
  assert.equal(state.documents.find((d) => d.id === "q1").number, "QUO-2026-0001-2");
  assert.equal(state.documents.find((d) => d.id === "i1").quoteNumber, "QUO-2026-0001-2");
});

test("invoices already made from a quote are found", () => {
  const quote = sampleDoc({ id: "q", kind: "quote", number: "QUO-2026-0001" });
  const state = sampleState(quote);
  assert.deepEqual(invoicesFromQuote(state.documents, quote), []);
  state.documents.push(quoteToInvoice(quote, state, "2026-04-01", "i"));
  assert.equal(invoicesFromQuote(state.documents, quote).length, 1);
});

test("every long text box has a length limit", () => {
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  const calls = [...main.matchAll(/textarea\((?:doc|settings)[^\n]*?(\d+), (\d+)\)/g)].map((m) => Number(m[2]));
  assert.deepEqual(calls.sort((a, b) => a - b), [500, 500, 1000, 1000, 2000]);
});

// Second review.

test("a number in the other kind's format does not move that kind's counter", () => {
  const state = sampleState();
  putDocument(state, sampleDoc({ number: "QUO-2026-0009" }));
  assert.deepEqual(state.counters, {});
  assert.equal(nextNumber(state, "quote", "2026-05-01"), "QUO-2026-0001");
  assert.equal(nextNumber(state, "invoice", "2026-05-01"), "INV-2026-0001");
  putDocument(state, sampleDoc({ id: "q", kind: "quote", number: "INV-2026-0004" }));
  assert.equal(nextNumber(state, "invoice", "2026-05-01"), "INV-2026-0001");
  putDocument(state, sampleDoc({ id: "i", number: "INV-2026-0004" }));
  assert.equal(nextNumber(state, "invoice", "2026-05-01"), "INV-2026-0005");
});

test("an import does not overwrite what another tab saved while the question was open", () => {
  const store = createStore(memoryStorage());
  store.replace(sampleState(sampleDoc()));
  const incoming = sampleState(sampleDoc({ updatedAt: LATER, notes: "from the file" }));
  const asked = [];
  const result = importMerge(store, incoming, (report) => {
    asked.push(report.updated);
    // Another tab saves a new invoice while the dialog is open.
    store.update((s) => s.documents.push(sampleDoc({ id: "other-tab", number: "INV-2026-0002" })));
    return true;
  });
  assert.deepEqual(asked, [1]);
  assert.deepEqual(store.load().documents.map((d) => d.id).sort(), ["doc-1", "other-tab"]);
  assert.equal(store.load().documents.find((d) => d.id === "doc-1").notes, "from the file");
  assert.deepEqual(result.state, store.load());
});

test("an import asks again when more documents would change after the answer", () => {
  const store = createStore(memoryStorage());
  store.replace(sampleState(sampleDoc()));
  const incoming = sampleState(sampleDoc({ updatedAt: LATER }), sampleDoc({ id: "b", number: "B", updatedAt: LATER }));
  const asked = [];
  const result = importMerge(store, incoming, (report) => {
    asked.push(report.updated);
    if (asked.length === 1) store.update((s) => s.documents.push(sampleDoc({ id: "b", number: "B" })));
    return asked.length === 1;
  });
  assert.deepEqual(asked, [1, 2]);
  assert.equal(result, null);
  assert.equal(store.load().documents.find((d) => d.id === "doc-1").updatedAt, sampleDoc().updatedAt, "nothing was imported");
  const before = store.raw();
  assert.equal(importMerge(store, incoming, () => false), null);
  assert.equal(store.raw(), before);
  const quiet = createStore(memoryStorage());
  assert.equal(importMerge(quiet, incoming, () => assert.fail("nothing here changes, so no question")).report.added, 2);
});

test("a reminder for a document with Arabic-Indic digits uses them for the date and the days too", () => {
  const ar = reminderText(sampleDoc({ digits: "arabic" }), "2026-03-20").body;
  assert.match(ar, /١٥\/٠٣\/٢٠٢٦/);
  assert.match(ar, /عدد أيام التأخير: ٥\)/);
  assert.match(ar, /١٬١٩٤٫٨٠٠ JOD/);
  assert.doesNotMatch(ar.replace(/INV-2026-0001/g, ""), /[0-9]/, "no Latin digits besides the document number");
  const latin = reminderText(sampleDoc({ lang: "en" }), "2026-03-20").body;
  assert.match(latin, /was due on 15\/03\/2026 \(days overdue: 5\)/);
});
