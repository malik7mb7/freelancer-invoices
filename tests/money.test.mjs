import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseDecimal, plain, trimmed, formatMoney, lineAmount, taxAmount, addMoney, moneyInWords, decimalsOf, DECIMALS, MAX_MINOR,
} from "../app/money.js";

const code = (c) => (e) => e.code === c;

test("currencies have the right number of decimals", () => {
  for (const c of ["JOD", "KWD", "BHD", "OMR"]) assert.equal(DECIMALS[c], 3);
  for (const c of ["USD", "EUR", "SAR", "AED", "EGP"]) assert.equal(DECIMALS[c], 2);
  assert.throws(() => decimalsOf("XXX"), code("currency"));
  assert.throws(() => decimalsOf("__proto__"), code("currency"));
});

test("typed amounts become integers", () => {
  assert.equal(parseDecimal("15.5", 3), 15500);
  assert.equal(parseDecimal("0.001", 3), 1);
  assert.equal(parseDecimal(".5", 2), 50);
  assert.equal(parseDecimal("5.", 2), 500);
  assert.equal(parseDecimal("1,234,567.89", 2), 123456789);
  assert.equal(parseDecimal(" 1.2300 ", 2), 123);
  assert.equal(parseDecimal("١٢٫٣٤٥", 3), 12345);
  assert.equal(parseDecimal("١٬٠٠٠", 2), 100000);
  // 0.1 + 0.2 stays exact in integers.
  assert.equal(parseDecimal("0.1", 2) + parseDecimal("0.2", 2), parseDecimal("0.3", 2));
});

test("unclear or impossible input is rejected, not guessed", () => {
  for (const bad of ["", ".", "1,5", "12,34", "1.2.3", "-1", "+1", "1e3", "abc", "0x10", "1 000"]) {
    assert.throws(() => parseDecimal(bad, 2), code("number"), bad);
  }
  assert.throws(() => parseDecimal("1.001", 2), code("decimals"));
  assert.throws(() => parseDecimal("999999999999999", 2), code("tooLarge"));
});

test("formatting keeps every decimal of the currency", () => {
  assert.equal(plain(5, 3), "0.005");
  assert.equal(plain(7, 0), "7");
  assert.equal(trimmed(12500, 3), "12.5");
  assert.equal(trimmed(1000, 3), "1");
  assert.equal(trimmed(10, 0), "10");
  assert.equal(formatMoney(1334000, "JOD"), "1,334.000");
  assert.equal(formatMoney(5, "USD"), "0.05");
  assert.equal(formatMoney(123456789, "USD"), "1,234,567.89");
  assert.equal(formatMoney(1234500, "JOD", "arabic"), "١٬٢٣٤٫٥٠٠");
  assert.equal(formatMoney(10n ** 18n, "USD"), "10,000,000,000,000,000.00");
  assert.throws(() => formatMoney(1.5, "USD"), code("number"));
});

test("quantity and tax round half up, exactly", () => {
  assert.equal(lineAmount(333, 500), 167); // 166.5
  assert.equal(lineAmount(333, 499), 166);
  assert.equal(taxAmount(50, 100), 1); // 0.5
  assert.equal(taxAmount(1157500 - 7500, 1600), 184000);
  assert.equal(lineAmount(9_000_000_000_001, 1000), 9_000_000_000_001);
  assert.throws(() => lineAmount(MAX_MINOR, 2000), code("tooLarge"));
  assert.throws(() => addMoney(MAX_MINOR, 1), code("tooLarge"));
});

test("amounts in Arabic words", () => {
  assert.equal(moneyInWords(1334000, "JOD"), "فقط ألف وثلاثمائة وأربعة وثلاثون ديناراً لا غير");
  assert.equal(moneyInWords(1005, "JOD"), "فقط دينار واحد وخمسة فلوس لا غير");
  assert.equal(moneyInWords(300, "EGP"), "فقط ثلاثة جنيهات لا غير");
  assert.equal(moneyInWords(100, "EUR"), null);
  for (const c of Object.keys(DECIMALS)) assert.doesNotThrow(() => moneyInWords(MAX_MINOR, c), c);
});
