import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY, MAX_FILE_BYTES, createStore, defaultState, parseBackup, validateState, validateDocument, mergeStates, putDocument,
} from "../app/store.js";
import { sampleDoc, sampleState, memoryStorage } from "./helpers.mjs";

const code = (c) => (e) => e.code === c;
const asFile = (state) => JSON.stringify(state);

test("a backup survives the round trip", () => {
  const state = sampleState(sampleDoc());
  assert.deepEqual(parseBackup(asFile(state)), state);
  assert.deepEqual(parseBackup("\uFEFF" + asFile(state)), state);
});

test("files that are not a backup are rejected", () => {
  assert.throws(() => parseBackup("not json"), code("notJson"));
  assert.throws(() => parseBackup("x".repeat(MAX_FILE_BYTES + 1)), code("fileTooLarge"));
  for (const bad of ["null", "[]", "7", '"text"', "{}"]) assert.throws(() => parseBackup(bad), code("invalidData"), bad);
});

test("imported values are checked field by field", () => {
  const cases = {
    "unknown field": (s) => (s.extra = 1),
    "unknown document field": (s) => (s.documents[0].html = "<b>"),
    "missing field": (s) => delete s.documents[0].notes,
    "wrong version": (s) => (s.version = 2),
    "price as text": (s) => (s.documents[0].lines[0].price = "850000"),
    "fractional price": (s) => (s.documents[0].lines[0].price = 1.5),
    "negative price": (s) => (s.documents[0].lines[0].price = -1),
    "huge price": (s) => (s.documents[0].lines[0].price = 1e18),
    "unknown currency": (s) => (s.documents[0].currency = "toString"),
    "bad date": (s) => (s.documents[0].dueDate = "2026-02-30"),
    "bad status": (s) => (s.documents[0].status = "paid"),
    "markup in an id": (s) => (s.documents[0].id = '"><img src=x>'),
    "no lines": (s) => (s.documents[0].lines = []),
    "too many lines": (s) => (s.documents[0].lines = Array(201).fill(s.documents[0].lines[0])),
    "long name": (s) => (s.documents[0].client.name = "a".repeat(201)),
    "empty client": (s) => (s.documents[0].client.name = "  "),
    "same id twice": (s) => s.documents.push({ ...s.documents[0], number: "INV-2026-0002" }),
    "bad counter": (s) => (s.counters = { nope: 1 }),
    "object as notes": (s) => (s.documents[0].notes = { toString: "x" }),
  };
  for (const [name, spoil] of Object.entries(cases)) {
    const state = structuredClone(sampleState(sampleDoc()));
    spoil(state);
    assert.throws(() => parseBackup(asFile(state)), code("invalidData"), name);
  }
});

test("rules between fields are checked too", () => {
  assert.throws(() => validateDocument(sampleDoc({ dueDate: "2026-02-01" })), code("dueBeforeIssue"));
  const paid = [{ id: "p1", date: "2026-03-02", amount: 5 }];
  assert.throws(() => validateDocument(sampleDoc({ status: "draft", payments: paid })), code("paymentsState"));
  assert.throws(() => validateDocument(sampleDoc({ kind: "quote", number: "QUO-2026-0001", payments: paid })), code("paymentsState"));
  assert.throws(() => validateDocument(sampleDoc({ payments: [{ id: "p1", date: "2026-03-02", amount: 99999999 }] })), code("overpaid"));
  assert.throws(() => validateState(sampleState(sampleDoc(), sampleDoc({ id: "other" }))), code("duplicateNumber"));
});

test("a prototype key in a file changes nothing", () => {
  const json = asFile(sampleState(sampleDoc())).replace('"version":1', '"__proto__":{"polluted":true},"version":1');
  assert.throws(() => parseBackup(json), code("invalidData"));
  assert.equal({}.polluted, undefined);
});

test("control and bidi override characters are removed; markup stays as text", () => {
  const doc = sampleDoc({ notes: "a\r\nb\u0000\u202E\u2066c" });
  doc.client.name = "<script>alert(1)</script>\nsecond\u202E";
  const clean = validateDocument(doc);
  assert.equal(clean.notes, "a\nbc");
  assert.equal(clean.client.name, "<script>alert(1)</script> second");
});

test("the store saves only valid data", () => {
  const storage = memoryStorage();
  const store = createStore(storage, "ar");
  assert.deepEqual(store.load(), defaultState("ar"));
  store.update((s) => putDocument(s, sampleDoc()));
  assert.equal(store.load().documents.length, 1);
  assert.equal(store.load().counters["INV-2026"], 1);
  const before = storage.getItem(STORAGE_KEY);
  assert.throws(() => store.update((s) => (s.documents[0].lines = [])), code("invalidData"));
  assert.equal(storage.getItem(STORAGE_KEY), before);
});

test("unreadable stored data is never overwritten by a change", () => {
  const storage = memoryStorage({ [STORAGE_KEY]: "{broken" });
  const store = createStore(storage);
  assert.throws(() => store.load(), code("notJson"));
  assert.throws(() => store.update(() => {}), code("notJson"));
  assert.equal(store.raw(), "{broken");
  store.replace(defaultState());
  assert.deepEqual(store.load(), defaultState());
});

test("a full or blocked storage is reported", () => {
  const storage = memoryStorage();
  storage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  assert.throws(() => createStore(storage).update(() => {}), code("storageFull"));
});

test("merging keeps the newer copy and renumbers clashes", () => {
  const mine = sampleState(sampleDoc({ notes: "mine" }), sampleDoc({ id: "b", number: "INV-2026-0002" }));
  const theirs = sampleState(
    sampleDoc({ notes: "theirs", updatedAt: "2026-04-01T00:00:00.000Z" }),
    sampleDoc({ id: "b", number: "INV-2026-0002", notes: "old", updatedAt: "2025-01-01T00:00:00.000Z" }),
    sampleDoc({ id: "c", number: "INV-2026-0003" }));
  theirs.documents.push(sampleDoc({ id: "d", number: "INV-2026-0009" }));
  mine.documents.push(sampleDoc({ id: "e", number: "INV-2026-0009" }));
  theirs.settings.seller.name = "Sami";
  theirs.counters = { "INV-2026": 20 };
  const { state, report } = mergeStates(mine, theirs);
  assert.deepEqual(report, { added: 2, updated: 1, renamed: 1, payments: 0, conflicts: 0 });
  const by = Object.fromEntries(state.documents.map((d) => [d.id, d]));
  assert.equal(by["doc-1"].notes, "theirs");
  assert.equal(by.b.notes, "");
  assert.equal(by.d.number, "INV-2026-0009-2");
  assert.equal(state.counters["INV-2026"], 20);
  assert.equal(state.settings.seller.name, "Sami");
  assert.equal(mine.documents[0].notes, "mine", "the input is not changed");
});
