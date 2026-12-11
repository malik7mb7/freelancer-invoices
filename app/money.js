// Money, quantities and rates as integers. No floating point touches an amount.

import { toLatinDigits, toArabicDigits } from "./vendor/arabic-kit/text.js";
import { amountToWords } from "./vendor/arabic-kit/words.js";
import { CURRENCIES as KIT } from "./vendor/arabic-kit/currencies.js";

const noun = (singular, dual, plural, accusative, gender = "m") => ({ singular, dual, plural, accusative, gender });

// Amounts in Arabic words: arabic-kit's currencies plus the Egyptian pound.
// EUR and GBP have no words entry, so their documents leave that line out.
const WORDS = {
  ...KIT,
  EGP: { decimals: 2, unit: noun("جنيه", "جنيهان", "جنيهات", "جنيهاً"), subunit: noun("قرش", "قرشان", "قروش", "قرشاً") },
};

/** Currency code -> decimal places. */
export const DECIMALS = Object.freeze({
  JOD: 3, KWD: 3, BHD: 3, OMR: 3, SAR: 2, QAR: 2, AED: 2, EGP: 2, USD: 2, EUR: 2, GBP: 2, SYP: 2, LBP: 2,
});

/** Largest amount in minor units. Keeps every sum exact and inside the range of the words code. */
export const MAX_MINOR = 99_999_999_999_999;

/** An input problem. `code` is a key the interface can translate. */
export class InputError extends Error {
  constructor(code, detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "InputError";
    this.code = code;
    this.detail = detail;
  }
}

export function decimalsOf(currency) {
  if (!Object.hasOwn(DECIMALS, currency)) throw new InputError("currency", String(currency).slice(0, 10));
  return DECIMALS[currency];
}

/**
 * Typed text -> whole number scaled by 10^places. "15.5" with 3 places -> 15500.
 * Accepts Arabic-Indic digits, "٫" and "٬". A comma is only a thousands separator,
 * so "1,5" is an error and never becomes 15. Extra decimals are an error, never rounded away.
 */
export function parseDecimal(text, places) {
  const s = toLatinDigits(String(text)).trim().replace(/٫/g, ".").replace(/٬/g, ",");
  const m = /^([1-9]\d{0,2}(?:,\d{3})+|\d+)?(?:\.(\d*))?$/.exec(s);
  if (!m || (m[1] === undefined && !m[2])) throw new InputError("number", s.slice(0, 30));
  const fraction = (m[2] ?? "").replace(/0+$/, "");
  if (fraction.length > places) throw new InputError("decimals", String(places));
  const value = BigInt((m[1] ?? "0").replace(/,/g, "") + fraction.padEnd(places, "0"));
  if (value > BigInt(MAX_MINOR)) throw new InputError("tooLarge");
  return Number(value);
}

/**
 * For input with a thousands separator: the amount as it was understood ("1,500" -> "1,500.000"),
 * so the user can check it. Empty for input without a separator or input that is not valid.
 */
export function readBack(text, currency) {
  if (!/[,٬]/.test(text)) return "";
  try {
    return formatMoney(parseDecimal(text, decimalsOf(currency)), currency);
  } catch {
    return "";
  }
}

function checkMinor(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new InputError("number", String(n));
  return n;
}

/** Scaled integer -> plain text: (1334000, 3) -> "1334.000". */
export function plain(value, places) {
  // A BigInt is a total of many documents; it is already exact.
  const s = String(typeof value === "bigint" ? value : checkMinor(value)).padStart(places + 1, "0");
  return places ? `${s.slice(0, -places)}.${s.slice(-places)}` : s;
}

/** Like plain() but without needless zeros, for quantities and rates: (12500, 3) -> "12.5". */
export function trimmed(value, places) {
  const s = plain(value, places);
  return places ? s.replace(/\.?0+$/, "") : s;
}

function localize(s, digits) {
  return digits === "arabic" ? toArabicDigits(s.replace(/,/g, "٬").replace(".", "٫")) : s;
}

/** Amount for display with thousands separators. digits: "latin" (default) or "arabic". */
export function formatMoney(minor, currency, digits = "latin") {
  const [whole, fraction] = plain(minor, decimalsOf(currency)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  return localize(fraction === undefined ? grouped : `${grouped}.${fraction}`, digits);
}

/** Quantity (thousandths) or rate (hundredths of a percent) for display. */
export function formatScaled(value, places, digits = "latin") {
  return localize(trimmed(value, places), digits);
}

// a * b / divisor, rounded half up, exact.
function scaled(a, b, divisor) {
  const d = BigInt(divisor);
  const result = (BigInt(checkMinor(a)) * BigInt(checkMinor(b)) * 2n + d) / (2n * d);
  if (result > BigInt(MAX_MINOR)) throw new InputError("tooLarge");
  return Number(result);
}

/** Unit price (minor units) x quantity (thousandths). */
export const lineAmount = (price, qty) => scaled(price, qty, 1000);

/** Tax on an amount for a rate in hundredths of a percent (1600 = 16%). */
export const taxAmount = (net, rate) => scaled(net, rate, 10000);

export function addMoney(...amounts) {
  let sum = 0;
  for (const a of amounts) {
    sum += checkMinor(a);
    if (sum > MAX_MINOR) throw new InputError("tooLarge");
  }
  return sum;
}

/** The amount in formal Arabic words, or null for a currency without words. */
export function moneyInWords(minor, currency) {
  if (!Object.hasOwn(WORDS, currency)) return null;
  return amountToWords(plain(minor, decimalsOf(currency)), WORDS[currency], { only: true });
}
