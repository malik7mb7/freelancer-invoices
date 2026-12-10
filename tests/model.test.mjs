import { test } from "node:test";
import assert from "node:assert/strict";
import { isDate, today, addDays, daysBetween } from "../app/dates.js";
import {
  computeTotals, statusOf, overdueList, owedByCurrency, nextNumber, quoteToInvoice, copyDocument,
} from "../app/model.js";
import { sampleDoc, sampleState } from "./helpers.mjs";

test("dates", () => {
  assert.ok(isDate("2028-02-29"));
  for (const bad of ["2026-02-29", "2026-13-01", "2026-1-1", "0099-01-01", "", null, 20260101]) assert.ok(!isDate(bad), String(bad));
  assert.equal(addDays("2026-12-25", 14), "2027-01-08");
  assert.equal(daysBetween("2026-03-27", "2026-03-30"), 3);
  assert.equal(daysBetween("2026-03-30", "2026-03-27"), -3);
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("totals of an invoice", () => {
  const t = computeTotals(sampleDoc());
  assert.equal(t.gross, 1037500);
  assert.equal(t.discount, 7500);
  assert.equal(t.net, 1030000);
  assert.equal(t.tax, 164800);
  assert.equal(t.total, 1194800);
  assert.equal(t.balance, 1194800);
  assert.deepEqual(t.byRate, [[1600, 164800]]);
});

test("impossible documents are errors", () => {
  const doc = sampleDoc();
  doc.lines[0].discount = 850001;
  assert.throws(() => computeTotals(doc), (e) => e.code === "discount" && e.detail === "1");
  assert.throws(() => computeTotals(sampleDoc({ payments: [{ id: "p1", date: "2026-03-02", amount: 1194801 }] })), (e) => e.code === "overpaid");
});

test("status follows payments and dates", () => {
  assert.equal(statusOf(sampleDoc(), "2026-03-15"), "sent");
  assert.equal(statusOf(sampleDoc(), "2026-03-16"), "overdue");
  assert.equal(statusOf(sampleDoc({ status: "draft" }), "2027-01-01"), "draft");
  assert.equal(statusOf(sampleDoc({ status: "cancelled" }), "2027-01-01"), "cancelled");
  assert.equal(statusOf(sampleDoc({ payments: [{ id: "p1", date: "2026-03-02", amount: 1194800 }] }), "2027-01-01"), "paid");
  assert.equal(statusOf(sampleDoc({ payments: [{ id: "p1", date: "2026-03-02", amount: 1000 }] }), "2027-01-01"), "overdue");
  assert.equal(statusOf(sampleDoc({ kind: "quote" }), "2026-03-16"), "expired");
  assert.equal(statusOf(sampleDoc({ kind: "quote", status: "accepted" }), "2027-01-01"), "accepted");
});

test("overdue list and amounts owed per currency", () => {
  const docs = [
    sampleDoc({ payments: [{ id: "p1", date: "2026-03-02", amount: 194800 }] }),
    sampleDoc({ id: "b", number: "INV-2026-0002", currency: "USD", dueDate: "2026-03-05" }),
    sampleDoc({ id: "c", number: "INV-2026-0003", dueDate: "2026-12-31" }),
    sampleDoc({ id: "d", number: "INV-2026-0004", status: "draft" }),
    sampleDoc({ id: "e", number: "QUO-2026-0001", kind: "quote" }),
  ];
  const late = overdueList(docs, "2026-03-20");
  assert.deepEqual(late.map((x) => [x.doc.id, x.days]), [["b", 15], ["doc-1", 5]]);
  assert.deepEqual(owedByCurrency(docs, "2026-03-20"), {
    JOD: { owed: 1000000n + 1194800n, overdue: 1000000n },
    USD: { owed: 1194800n, overdue: 1194800n },
  });
});

test("numbers continue and are not reused", () => {
  const state = sampleState(sampleDoc({ number: "INV-2026-0007" }), sampleDoc({ id: "x", number: "my own number" }));
  assert.equal(nextNumber(state, "invoice", "2026-05-01"), "INV-2026-0008");
  assert.equal(nextNumber(state, "invoice", "2027-01-01"), "INV-2027-0001");
  assert.equal(nextNumber(state, "quote", "2026-05-01"), "QUO-2026-0001");
  state.documents = [];
  state.counters = { "INV-2026": 7 };
  assert.equal(nextNumber(state, "invoice", "2026-05-01"), "INV-2026-0008");
});

test("a quote becomes a new draft invoice with the same lines", () => {
  const quote = sampleDoc({ kind: "quote", number: "QUO-2026-0003", status: "accepted" });
  const invoice = quoteToInvoice(quote, sampleState(quote), "2026-04-01", "new-id");
  assert.equal(invoice.kind, "invoice");
  assert.equal(invoice.status, "draft");
  assert.equal(invoice.number, "INV-2026-0001");
  assert.equal(invoice.quoteNumber, "QUO-2026-0003");
  assert.equal(invoice.dueDate, "2026-04-15");
  assert.deepEqual(invoice.lines, quote.lines);
  invoice.lines[0].price = 1;
  assert.equal(quote.lines[0].price, 850000, "the copy does not share lines");
  assert.throws(() => quoteToInvoice(sampleDoc(), sampleState(), "2026-04-01", "y"), (e) => e.code === "notQuote");
  const copy = copyDocument(sampleDoc({ payments: [{ id: "p1", date: "2026-03-02", amount: 1 }] }), "invoice", sampleState(), "2026-04-01", "z");
  assert.deepEqual(copy.payments, []);
});
