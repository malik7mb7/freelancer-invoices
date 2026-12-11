// The stored data and the backup file. Everything that is read, from localStorage or from an
// imported file, and everything that is written, goes through validateState().

import { isDate } from "./dates.js";
import { InputError, DECIMALS, MAX_MINOR } from "./money.js";
import { KINDS, STATUSES, computeTotals, sequenceOf, nextNumber } from "./model.js";

export const STORAGE_KEY = "freelancer-invoices";
/** Browsers give a page about this much localStorage (counted in characters). */
export const MAX_STORED_CHARS = 5 * 1024 * 1024;
/** An imported file may be much larger: Arabic takes more bytes than characters, and a file may be indented. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_DOCUMENTS = 5000;
const MAX_LINES = 200;
const MAX_PAYMENTS = 100;

export function defaultState(uiLang = "en") {
  return {
    app: STORAGE_KEY,
    version: 1,
    settings: {
      seller: { name: "", address: "", email: "", phone: "", taxId: "" },
      paymentDetails: "",
      currency: "JOD",
      taxRate: 0,
      dueDays: 14,
      lang: uiLang,
      digits: "latin",
      uiLang,
    },
    counters: {},
    documents: [],
    lastExport: "",
  };
}

const fail = (path) => {
  throw new InputError("invalidData", path);
};

// An object with exactly these keys; builds a clean copy field by field.
function object(value, path, shape) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path);
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(shape, key)) fail(`${path}.${key.slice(0, 30)}`);
  }
  const out = {};
  for (const [key, check] of Object.entries(shape)) {
    if (!Object.hasOwn(value, key)) fail(`${path}.${key}`);
    out[key] = check(value[key], `${path}.${key}`);
  }
  return out;
}

const list = (max, item) => (value, path) => {
  if (!Array.isArray(value) || value.length > max) fail(path);
  return value.map((v, i) => item(v, `${path}[${i}]`));
};

// Control characters and the bidi embedding, override and isolate marks, which can disguise text.
const UNSAFE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

const text = (max, { multiline = false, required = false } = {}) => (value, path) => {
  if (typeof value !== "string") fail(path);
  // A lone half of a surrogate pair would make encodeURIComponent() throw.
  let s = value.replace(/\r\n?/g, "\n").replace(UNSAFE, "").replace(/\p{Surrogate}/gu, "");
  if (!multiline) s = s.replace(/[\n\t]+/g, " ");
  s = s.trim();
  if (s.length > max || (required && !s)) fail(path);
  return s;
};

const int = (min, max) => (value, path) => (Number.isInteger(value) && value >= min && value <= max ? value : fail(path));
const oneOf = (values) => (value, path) => (values.includes(value) ? value : fail(path));
const date = (value, path) => (isDate(value) ? value : fail(path));
const optional = (check) => (value, path) => (value === "" ? "" : check(value, path));
const stamp = optional((v, path) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) ? v : fail(path)));
const id = (value, path) => (typeof value === "string" && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : fail(path));

const party = (required) => (value, path) =>
  object(value, path, {
    name: text(200, { required }),
    address: text(500, { multiline: true }),
    email: text(200),
    phone: text(60),
    taxId: text(60),
  });

const currency = oneOf(Object.keys(DECIMALS));
const rate = int(0, 10000);

const line = (value, path) =>
  object(value, path, {
    description: text(500, { multiline: true, required: true }),
    qty: int(1, 1_000_000_000),
    price: int(0, MAX_MINOR),
    discount: int(0, MAX_MINOR),
    taxRate: rate,
  });

const payment = (value, path) => object(value, path, { id, date, amount: int(1, MAX_MINOR) });

export function validateDocument(value, path = "document") {
  const doc = object(value, path, {
    id,
    kind: oneOf(KINDS),
    number: text(40, { required: true }),
    lang: oneOf(["ar", "en"]),
    digits: oneOf(["latin", "arabic"]),
    currency,
    issueDate: date,
    dueDate: date,
    status: text(20),
    seller: party(false),
    client: party(true),
    lines: list(MAX_LINES, line),
    notes: text(2000, { multiline: true }),
    paymentDetails: text(1000, { multiline: true }),
    payments: list(MAX_PAYMENTS, payment),
    reminders: list(100, date),
    quoteNumber: text(40),
    updatedAt: stamp,
  });
  if (!STATUSES[doc.kind].includes(doc.status)) fail(`${path}.status`);
  if (!doc.lines.length) fail(`${path}.lines`);
  if (doc.dueDate < doc.issueDate) throw new InputError("dueBeforeIssue", doc.number);
  if (doc.payments.length && (doc.kind !== "invoice" || doc.status !== "sent")) throw new InputError("paymentsState", doc.number);
  if (new Set(doc.payments.map((x) => x.id)).size !== doc.payments.length) fail(`${path}.payments`);
  computeTotals(doc);
  return doc;
}

export function validateState(value) {
  const state = object(value, "data", {
    app: oneOf([STORAGE_KEY]),
    version: oneOf([1]),
    settings: (v, p) =>
      object(v, p, {
        seller: party(false),
        paymentDetails: text(1000, { multiline: true }),
        currency,
        taxRate: rate,
        dueDays: int(0, 365),
        lang: oneOf(["ar", "en"]),
        digits: oneOf(["latin", "arabic"]),
        uiLang: oneOf(["ar", "en"]),
      }),
    counters: (v, p) => {
      if (typeof v !== "object" || v === null || Array.isArray(v) || Object.keys(v).length > 500) fail(p);
      const out = {};
      for (const [key, n] of Object.entries(v)) {
        if (!/^(INV|QUO)-\d{4}$/.test(key)) fail(p);
        out[key] = int(0, 999_999_999)(n, `${p}.${key}`);
      }
      return out;
    },
    documents: list(MAX_DOCUMENTS, validateDocument),
    lastExport: optional(date),
  });
  const ids = new Set();
  const numbers = new Set();
  for (const doc of state.documents) {
    if (ids.has(doc.id)) fail("data.documents.id");
    ids.add(doc.id);
    const key = `${doc.kind} ${doc.number}`;
    if (numbers.has(key)) throw new InputError("duplicateNumber", doc.number);
    numbers.add(key);
  }
  return state;
}

/** Parse the text of a backup file (or of the stored value). A bad file throws and changes nothing. */
export function parseBackup(textValue) {
  if (typeof textValue !== "string" || textValue.length > MAX_FILE_BYTES) throw new InputError("fileTooLarge");
  let data;
  try {
    data = JSON.parse(textValue.replace(/^\uFEFF/, ""));
  } catch {
    throw new InputError("notJson");
  }
  return validateState(data);
}

/** Put a document in the state (new or edited) and move its number counter forward. */
export function putDocument(state, doc) {
  const i = state.documents.findIndex((d) => d.id === doc.id);
  if (i === -1) state.documents.push(doc);
  else state.documents[i] = doc;
  const s = sequenceOf(doc.number, doc.kind);
  if (s) state.counters[s.key] = Math.max(state.counters[s.key] ?? 0, s.value);
}

/**
 * Save the editor's document. `base` is the updatedAt the editor started from; if the stored
 * document has changed since, this throws "changed" unless `overwrite` is set.
 */
export function applyEdit(state, draft, { isNew, proposed, quoteId, base, overwrite = false, now = new Date() }) {
  const stored = state.documents.find((d) => d.id === draft.id);
  if (!stored && !isNew) throw new InputError("deleted");
  if (stored && !overwrite && stored.updatedAt !== base) throw new InputError("changed");
  // Payments are plain numbers of the smallest unit: another currency would change what was paid.
  if (stored?.payments.length && stored.currency !== draft.currency) throw new InputError("currencyLocked");
  const number = isNew && draft.number === proposed ? nextNumber(state, draft.kind, draft.issueDate) : draft.number;
  const status = stored?.status ?? "draft";
  const doc = validateDocument({
    ...draft,
    number,
    status,
    seller: status === "draft" ? { ...state.settings.seller } : draft.seller,
    // Payments and reminders are changed on the document screen only; keep the stored ones.
    payments: stored?.payments ?? [],
    reminders: stored?.reminders ?? [],
    updatedAt: now.toISOString(),
  });
  putDocument(state, doc);
  const quote = state.documents.find((d) => d.id === quoteId);
  if (quote) Object.assign(quote, { status: "accepted", updatedAt: doc.updatedAt });
  return doc;
}

export function removePayment(doc, paymentId) {
  doc.payments = doc.payments.filter((p) => p.id !== paymentId);
}

// The interface language is switched from the header and is not part of the settings form.
const formSettings = ({ uiLang, ...rest }) => JSON.stringify(rest);

/** Save the settings form. Throws "changed" if they were changed elsewhere since `base`. */
export function applySettings(state, settings, base, overwrite = false) {
  if (!overwrite && formSettings(state.settings) !== formSettings(base)) throw new InputError("changed");
  state.settings = { ...settings, uiLang: state.settings.uiLang };
}

const isDefaultSettings = (settings) => ["ar", "en"].some((l) => formSettings(defaultState(l).settings) === formSettings(settings));

/** Write the backup file first, and only then note that a backup was made. */
export function exportBackup(store, date, save) {
  save(`${STORAGE_KEY}-${date}.json`, JSON.stringify({ ...store.load(), lastExport: date }));
  return store.update((state) => {
    state.lastExport = date;
  });
}

// The two copies of one document: the newer one wins, and payments and reminders of both are kept.
// Returns null when they cannot be combined without losing or changing money.
function combine(mine, theirs) {
  if (mine.kind !== theirs.kind) return null;
  const [winner, loser] = theirs.updatedAt > mine.updatedAt ? [theirs, mine] : [mine, theirs];
  const doc = structuredClone(winner);
  const extra = loser.payments.filter((p) => !winner.payments.some((q) => q.id === p.id));
  if (extra.length) {
    if (loser.currency !== winner.currency || winner.status === "cancelled") return null;
    doc.payments = [...doc.payments, ...extra].sort((a, b) => a.date.localeCompare(b.date));
    doc.status = "sent";
  }
  const reminders = loser.reminders.filter((r) => !winner.reminders.includes(r));
  if (reminders.length) doc.reminders = [...doc.reminders, ...reminders].sort().slice(-100);
  try {
    return validateDocument(doc);
  } catch {
    return null;
  }
}

/**
 * Add an imported backup to the current data. A different document with a number already in use
 * gets "-2", "-3", ... added. A document that cannot be combined stays as it is ("conflicts").
 */
export function mergeStates(current, incoming) {
  const result = structuredClone(current);
  const report = { added: 0, updated: 0, renamed: 0, payments: 0, conflicts: 0 };
  const quoteNumbers = new Map(); // number in the file -> number here
  // Quotes first, so that invoices can follow a quote that gets another number.
  const quotesFirst = [...incoming.documents].sort((a, b) => (b.kind === "quote") - (a.kind === "quote"));
  for (const original of quotesFirst) {
    const doc = structuredClone(original);
    if (doc.kind === "invoice") doc.quoteNumber = quoteNumbers.get(doc.quoteNumber) ?? doc.quoteNumber;
    const mine = result.documents.find((d) => d.id === doc.id);
    const copy = mine ? combine(mine, doc) : doc;
    if (!copy) {
      report.conflicts++;
      continue;
    }
    const base = copy.number;
    const taken = (n) => result.documents.some((d) => d.id !== copy.id && d.kind === copy.kind && d.number === n);
    for (let n = 2; taken(copy.number); n++) copy.number = `${base.slice(0, 34)}-${n}`;
    if (copy.kind === "quote" && copy.number !== original.number) quoteNumbers.set(original.number, copy.number);
    if (mine && JSON.stringify(mine) === JSON.stringify(copy)) continue;
    if (copy.number !== base) report.renamed++;
    report[mine ? "updated" : "added"]++;
    if (mine) report.payments += copy.payments.filter((p) => !mine.payments.some((q) => q.id === p.id)).length;
    putDocument(result, copy);
  }
  for (const [key, n] of Object.entries(incoming.counters)) result.counters[key] = Math.max(result.counters[key] ?? 0, n);
  if (isDefaultSettings(result.settings)) result.settings = structuredClone({ ...incoming.settings, uiLang: result.settings.uiLang });
  return { state: validateState(result), report };
}

/**
 * Add an imported backup to the stored data. `ask(report)` is called when the file changes
 * documents that are already here; false stops the import. A question can stay open for a
 * long time and another tab may save meanwhile, so the merge is made again from the data
 * stored after the answer. Returns { state, report }, or null when the user said no.
 */
export function importMerge(store, incoming, ask) {
  let accepted = 0;
  for (;;) {
    const merged = mergeStates(store.load(), incoming);
    if (merged.report.updated <= accepted) return { state: store.replace(merged.state), report: merged.report };
    if (!ask(merged.report)) return null;
    accepted = merged.report.updated;
  }
}

/**
 * The data in a Web Storage object. Every change starts from the stored value, so a second
 * open tab is not overwritten, and unreadable data is never replaced by a change.
 */
export function createStore(storage, uiLang = "en") {
  const load = () => {
    const raw = storage.getItem(STORAGE_KEY);
    return raw === null ? defaultState(uiLang) : parseBackup(raw);
  };
  const write = (state) => {
    const json = JSON.stringify(validateState(state));
    if (json.length > MAX_STORED_CHARS) throw new InputError("storageFull");
    try {
      storage.setItem(STORAGE_KEY, json);
    } catch {
      throw new InputError("storageFull");
    }
    return JSON.parse(json);
  };
  return {
    load,
    /** Apply a change to the stored data and return the new state. */
    update(change) {
      const state = load();
      change(state);
      return write(state);
    },
    /** Replace everything, also when the stored value is unreadable. */
    replace: write,
    raw: () => storage.getItem(STORAGE_KEY),
    clear: () => storage.removeItem(STORAGE_KEY),
  };
}
