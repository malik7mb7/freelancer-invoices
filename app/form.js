// The editor's text fields <-> a document with integer amounts.

import { InputError, decimalsOf, parseDecimal, plain, trimmed } from "./money.js";
import { isDate } from "./dates.js";

/** A document line as the editor shows it. */
export function lineToForm(line, currency) {
  const places = decimalsOf(currency);
  return {
    description: line.description,
    qty: trimmed(line.qty, 3),
    price: line.price ? plain(line.price, places) : "",
    discount: line.discount ? plain(line.discount, places) : "",
    taxRate: trimmed(line.taxRate, 2),
  };
}

/** What the user typed -> a line with integers. Throws InputError. */
export function lineFromForm(form, currency) {
  const places = decimalsOf(currency);
  const number = (value, scale, empty) => (String(value).trim() === "" ? empty : parseDecimal(value, scale));
  const qty = number(form.qty, 3, 0);
  if (qty <= 0 || qty > 1_000_000_000) throw new InputError("qty");
  const taxRate = number(form.taxRate, 2, 0);
  if (taxRate > 10000) throw new InputError("taxRate");
  return {
    description: String(form.description).trim(),
    qty,
    price: number(form.price, places, 0),
    discount: number(form.discount, places, 0),
    taxRate,
  };
}

/** Give a clear message for empty required fields before the strict validation runs. */
export function checkRequired(doc) {
  const filled = (s) => String(s).trim() !== "";
  if (!filled(doc.number) || !filled(doc.client.name) || !isDate(doc.issueDate) || !isDate(doc.dueDate)
    || doc.lines.length === 0 || !doc.lines.every((l) => filled(l.description))) {
    throw new InputError("required");
  }
}
