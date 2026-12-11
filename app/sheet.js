// The printable page of an invoice or a quote, in the document's own language and direction.

import { h } from "./dom.js";
import { showDate } from "./dates.js";
import { toArabicDigits } from "./vendor/arabic-kit/text.js";
import { t } from "./i18n.js";
import { formatMoney, formatScaled, moneyInWords } from "./money.js";
import { computeTotals } from "./model.js";

export function documentSheet(dom, doc) {
  const el = (...args) => h(dom, ...args);
  const L = (key) => t(doc.lang, key);
  const totals = computeTotals(doc);
  const money = (minor) => el("bdi", { dir: "ltr" }, formatMoney(minor, doc.currency, doc.digits));
  const scaled = (value, places) => el("bdi", { dir: "ltr" }, formatScaled(value, places, doc.digits));
  const ltr = (value) => el("bdi", { dir: "ltr" }, value);
  const date = (value) => ltr(doc.digits === "arabic" ? toArabicDigits(showDate(value)) : showDate(value));

  const party = (who, heading) => {
    const rows = [["taxId", who.taxId], ["phone", who.phone], ["email", who.email]];
    return el("div", { class: "party" },
      el("h3", {}, heading),
      el("p", { class: "party-name" }, el("bdi", {}, who.name)),
      who.address && el("p", { class: "pre" }, el("bdi", {}, who.address)),
      rows.map(([key, value]) => value && el("p", {}, `${L(key)}: `, ltr(value))));
  };

  const meta = [
    [L("number"), ltr(doc.number)],
    [L("issueDate"), date(doc.issueDate)],
    [L(doc.kind === "quote" ? "validUntil" : "dueDate"), date(doc.dueDate)],
    doc.quoteNumber && [L("fromQuote"), ltr(doc.quoteNumber)],
  ].filter(Boolean);

  const hasDiscount = totals.discount > 0;
  const hasTax = doc.lines.some((l) => l.taxRate > 0);
  const columns = ["description", "qty", "price", hasDiscount && "discount", hasTax && "taxRate", "amount"].filter(Boolean);

  const rows = doc.lines.map((line, i) =>
    el("tr", {},
      el("td", { class: "pre" }, el("bdi", {}, line.description)),
      el("td", { class: "num" }, scaled(line.qty, 3)),
      el("td", { class: "num" }, money(line.price)),
      hasDiscount && el("td", { class: "num" }, line.discount ? money(line.discount) : ""),
      hasTax && el("td", { class: "num" }, scaled(line.taxRate, 2)),
      el("td", { class: "num" }, money(totals.lines[i].net))));

  const sumRow = (label, minor, cls) => el("tr", { class: cls }, el("th", {}, label), el("td", { class: "num" }, money(minor)));
  const sums = [
    sumRow(L("subtotal"), totals.gross),
    hasDiscount && sumRow(L("totalDiscount"), totals.discount),
    totals.byRate.map(([rate, tax]) =>
      el("tr", {}, el("th", {}, `${L("tax")} `, ltr(formatScaled(rate, 2, doc.digits) + (doc.digits === "arabic" ? "٪" : "%"))), el("td", { class: "num" }, money(tax)))),
    sumRow(`${L("total")} (${doc.currency})`, totals.total, "grand"),
    totals.paid > 0 && sumRow(L("paidAmount"), totals.paid),
    totals.paid > 0 && sumRow(L("balance"), totals.balance, "grand"),
  ];

  // Words are written in Arabic only.
  const words = doc.lang === "ar" ? moneyInWords(totals.total, doc.currency) : null;

  // A draft or a cancelled document must not pass for a real one on paper.
  const mark = doc.status === "draft" || doc.status === "cancelled" ? el("p", { class: "mark" }, L(doc.status)) : null;

  return el("article", { class: "sheet", lang: doc.lang, dir: doc.lang === "ar" ? "rtl" : "ltr" },
    mark,
    el("header", { class: "sheet-head" },
      el("div", {},
        el("h2", {}, L(doc.kind)),
        el("table", { class: "meta" }, el("tbody", {}, meta.map(([k, v]) => el("tr", {}, el("th", {}, k), el("td", {}, v)))))),
      party(doc.seller, L("from"))),
    party(doc.client, L("to")),
    el("table", { class: "lines" },
      el("thead", {}, el("tr", {}, columns.map((c) => el("th", { class: c === "description" ? "" : "num" }, L(c))))),
      el("tbody", {}, rows)),
    el("table", { class: "sums" }, el("tbody", {}, sums)),
    words && el("p", { class: "words" }, `${L("inWords")}: `, el("strong", {}, words)),
    doc.paymentDetails && el("section", {}, el("h3", {}, L("paymentDetails")), el("p", { class: "pre" }, el("bdi", {}, doc.paymentDetails))),
    doc.notes && el("section", {}, el("h3", {}, L("notes")), el("p", { class: "pre" }, el("bdi", {}, doc.notes))));
}
