// Documents: totals, statuses, overdue invoices, numbering and quote conversion.

import { addDays, daysBetween } from "./dates.js";
import { InputError, lineAmount, taxAmount, addMoney } from "./money.js";

export const KINDS = ["invoice", "quote"];
/** Statuses a person can set. "paid", "overdue" and "expired" are computed. */
export const STATUSES = { invoice: ["draft", "sent", "cancelled"], quote: ["draft", "sent", "accepted", "declined"] };

/** All amounts of a document, in minor units. Throws InputError when the lines are impossible. */
export function computeTotals(doc) {
  const byRate = new Map();
  const lines = doc.lines.map((line, i) => {
    const gross = lineAmount(line.price, line.qty);
    if (line.discount > gross) throw new InputError("discount", String(i + 1));
    const net = gross - line.discount;
    const tax = taxAmount(net, line.taxRate);
    if (line.taxRate > 0) byRate.set(line.taxRate, addMoney(byRate.get(line.taxRate) ?? 0, tax));
    return { gross, net, tax };
  });
  const sum = (key) => addMoney(...lines.map((l) => l[key]));
  const gross = sum("gross");
  const net = sum("net");
  const tax = sum("tax");
  const total = addMoney(net, tax);
  const paid = addMoney(...doc.payments.map((p) => p.amount));
  if (paid > total) throw new InputError("overpaid");
  return {
    lines, gross, net, tax, total, paid,
    discount: gross - net,
    balance: total - paid,
    byRate: [...byRate].sort((a, b) => a[0] - b[0]),
  };
}

/** The status to show on a given day. */
export function statusOf(doc, date, totals = computeTotals(doc)) {
  if (doc.kind === "quote") {
    return doc.status === "sent" && doc.dueDate < date ? "expired" : doc.status;
  }
  if (doc.status !== "sent") return doc.status;
  // Nothing to pay is neither "paid" nor late.
  if (totals.total === 0) return "sent";
  if (totals.balance === 0) return "paid";
  return doc.dueDate < date ? "overdue" : "sent";
}

/** Unpaid invoices past their due date, the latest ones first. */
export function overdueList(docs, date) {
  return docs
    .map((doc) => ({ doc, totals: computeTotals(doc) }))
    .filter((x) => x.doc.kind === "invoice" && statusOf(x.doc, date, x.totals) === "overdue")
    .map((x) => ({ ...x, days: daysBetween(x.doc.dueDate, date) }))
    .sort((a, b) => b.days - a.days || a.doc.number.localeCompare(b.doc.number));
}

/**
 * What clients owe, per currency (currencies are never added together).
 * Sums use BigInt so that many large invoices stay exact.
 */
export function owedByCurrency(docs, date) {
  const result = {};
  for (const doc of docs) {
    if (doc.kind !== "invoice") continue;
    const totals = computeTotals(doc);
    const status = statusOf(doc, date, totals);
    if (status !== "sent" && status !== "overdue") continue;
    const row = (result[doc.currency] ??= { owed: 0n, overdue: 0n });
    row.owed += BigInt(totals.balance);
    if (status === "overdue") row.overdue += BigInt(totals.balance);
  }
  return result;
}

const PREFIX = { invoice: "INV", quote: "QUO" };
const NUMBER_RE = /^(INV|QUO)-(\d{4})-(\d{1,6})$/;

/**
 * The counter a number belongs to, or null for a number in the user's own format.
 * An invoice typed as "QUO-2026-0009" is not part of the quote sequence, and the reverse.
 */
export function sequenceOf(number, kind) {
  const m = NUMBER_RE.exec(number);
  return m && m[1] === PREFIX[kind] ? { key: `${m[1]}-${m[2]}`, value: Number(m[3]) } : null;
}

/** INV-2026-0001. A number is not reused after its document is deleted. */
export function nextNumber(state, kind, date) {
  const key = `${PREFIX[kind]}-${date.slice(0, 4)}`;
  let last = state.counters[key] ?? 0;
  for (const doc of state.documents) {
    const s = doc.kind === kind ? sequenceOf(doc.number, kind) : null;
    if (s?.key === key) last = Math.max(last, s.value);
  }
  // A longer number is not part of the sequence, so also step over any number already in use.
  const used = new Set(state.documents.filter((d) => d.kind === kind).map((d) => d.number));
  let number;
  do number = `${key}-${String(++last).padStart(4, "0")}`;
  while (used.has(number));
  return number;
}

/** Invoices already made from this quote. */
export const invoicesFromQuote = (docs, quote) => docs.filter((d) => d.kind === "invoice" && d.quoteNumber === quote.number);

export function newDocument(kind, settings, date, id) {
  return {
    id, kind,
    number: "",
    lang: settings.lang,
    digits: settings.digits,
    currency: settings.currency,
    issueDate: date,
    dueDate: addDays(date, settings.dueDays),
    status: "draft",
    seller: { ...settings.seller },
    client: { name: "", address: "", email: "", phone: "", taxId: "" },
    lines: [{ description: "", qty: 1000, price: 0, discount: 0, taxRate: settings.taxRate }],
    notes: "",
    paymentDetails: settings.paymentDetails,
    payments: [],
    reminders: [],
    quoteNumber: "",
    updatedAt: "",
  };
}

/** A new draft with the same client and lines. */
export function copyDocument(source, kind, state, date, id) {
  return {
    ...newDocument(kind, state.settings, date, id),
    lang: source.lang,
    digits: source.digits,
    currency: source.currency,
    client: { ...source.client },
    lines: source.lines.map((l) => ({ ...l })),
    notes: source.notes,
  };
}

export function quoteToInvoice(quote, state, date, id) {
  if (quote.kind !== "quote") throw new InputError("notQuote");
  const invoice = copyDocument(quote, "invoice", state, date, id);
  invoice.number = nextNumber(state, "invoice", date);
  invoice.quoteNumber = quote.number;
  return invoice;
}
