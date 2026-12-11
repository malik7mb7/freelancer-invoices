// Numbers and money amounts in Arabic words (tafqeet).

import { CURRENCIES } from "./currencies.js";
import { toLatinDigits, SPACE_CHARS, BIDI_MARKS } from "./text.js";

const MAX = 999_999_999_999;

// Invisible direction marks that apps put around and inside a number written as text.
const MARKS = new RegExp(`[${BIDI_MARKS}]`, "g");
const EDGE_SPACES = new RegExp(`^[${SPACE_CHARS}]+|[${SPACE_CHARS}]+$`, "g");
// Thousands separators: , and ٬ and spaces. They are accepted only between groups of three digits.
const GROUP = `[,٬${SPACE_CHARS}]`;
const HAS_GROUP = new RegExp(GROUP);
const GROUPED = new RegExp(`^-?\\d{1,3}(?:${GROUP}\\d{3})+$`);
const GROUPS = new RegExp(GROUP, "g");

// A number written as text, with Latin digits and without thousands separators.
// "1,250.5" -> "1250.5", "١٬٢٥٠٫٥" -> "1250.5". A separator anywhere else is an error,
// so a decimal comma ("1,5") is never read as a thousands separator (15).
function plainNumberText(text, error) {
  const s = toLatinDigits(text).replace(MARKS, "").replace(EDGE_SPACES, "");
  const dot = s.search(/[.٫]/);
  const whole = dot < 0 ? s : s.slice(0, dot);
  const rest = dot < 0 ? "" : "." + s.slice(dot + 1);
  if (!HAS_GROUP.test(whole)) return whole + rest;
  if (!GROUPED.test(whole)) throw new TypeError(`${error}: ${text}`);
  return whole.replace(GROUPS, "") + rest;
}

// Index = number. "m" counts a masculine noun, "f" a feminine noun.
const UNITS = {
  m: ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة"],
  f: ["", "واحدة", "اثنتان", "ثلاث", "أربع", "خمس", "ست", "سبع", "ثماني", "تسع", "عشر"],
};
const COMPOUND_UNITS = {
  m: ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"],
  f: ["", "إحدى", "اثنتان", "ثلاث", "أربع", "خمس", "ست", "سبع", "ثماني", "تسع"],
};
const TEENS = {
  m: ["أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"],
  f: ["إحدى عشرة", "اثنتا عشرة", "ثلاث عشرة", "أربع عشرة", "خمس عشرة", "ست عشرة", "سبع عشرة", "ثماني عشرة", "تسع عشرة"],
};
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUNDRED_PREFIX = ["", "", "", "ثلاث", "أربع", "خمس", "ست", "سبع", "ثمان", "تسع"];

// Scale words count like masculine nouns.
const SCALES = [
  null,
  { singular: "ألف", dual: "ألفان", plural: "آلاف", accusative: "ألفاً" },
  { singular: "مليون", dual: "مليونان", plural: "ملايين", accusative: "مليوناً" },
  { singular: "مليار", dual: "ملياران", plural: "مليارات", accusative: "ملياراً" },
];

function hundredsWord(h, hundred) {
  if (h === 0) return "";
  if (h === 1) return hundred;
  if (h === 2) return hundred.slice(0, -1) + "تان"; // مائة -> مائتان, مئة -> مئتان
  return HUNDRED_PREFIX[h] + hundred;
}

// Words for 1..999.
function below1000(n, g, hundred) {
  const parts = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) parts.push(hundredsWord(h, hundred));
  if (r >= 1 && r <= 10) parts.push(UNITS[g][r]);
  else if (r >= 11 && r <= 19) parts.push(TEENS[g][r - 11]);
  else if (r >= 20) {
    const u = r % 10;
    const t = Math.floor(r / 10);
    parts.push(u ? `${COMPOUND_UNITS[g][u]} و${TENS[t]}` : TENS[t]);
  }
  return parts.join(" و");
}

// "count of noun" for a scale word: 1 -> ألف, 2 -> ألفان, 3 -> ثلاثة آلاف, 11 -> أحد عشر ألفاً, 100 -> مائة ألف,
// 101 -> مائة ألف وألف.
function scalePhrase(count, scale, hundred) {
  if (count === 1) return scale.singular;
  if (count === 2) return scale.dual;
  const r = count % 100;
  // 101 000 -> مائة ألف وألف, 102 000 -> مائة ألف وألفان (formal style, not «مائة وواحد ألف»).
  if (r === 1 || r === 2) return `${scalePhrase(count - r, scale, hundred)} و${r === 1 ? scale.singular : scale.dual}`;
  const words = below1000(count, "m", hundred);
  if (r >= 3 && r <= 10) return `${words} ${scale.plural}`;
  if (r >= 11) return `${words} ${scale.accusative}`;
  return `${construct(words)} ${scale.singular}`;
}

// The last word of a number takes its construct form when a noun follows it.
const CONSTRUCT = new Map([
  ["مائتان", "مائتا"], ["مئتان", "مئتا"],
  ["ألفان", "ألفا"], ["مليونان", "مليونا"], ["ملياران", "مليارا"],
  ["ألفاً", "ألف"], ["مليوناً", "مليون"], ["ملياراً", "مليار"],
]);
function construct(words) {
  const i = words.lastIndexOf(" ");
  let head = words.slice(0, i + 1);
  let last = words.slice(i + 1);
  // The last word may carry the conjunction: "ألف ومائتان" -> "ألف ومائتا".
  if (last.startsWith("و") && CONSTRUCT.has(last.slice(1))) {
    head += "و";
    last = last.slice(1);
  }
  return CONSTRUCT.has(last) ? head + CONSTRUCT.get(last) : words;
}

function checkInteger(n) {
  if (typeof n === "bigint") n = Number(n);
  if (typeof n === "string") {
    const s = plainNumberText(n, "Not a whole number");
    if (!/^\d+$/.test(s)) throw new TypeError(`Not a whole number: ${n}`);
    n = Number(s);
  }
  if (typeof n !== "number" || !Number.isInteger(n)) throw new TypeError(`Not a whole number: ${n}`);
  if (n < 0 || n > MAX) throw new RangeError(`Number must be from 0 to ${MAX}: ${n}`);
  return n;
}

function hundredOption(o) {
  if (o.hundred === undefined || o.hundred === null) return "مائة";
  if (o.hundred !== "مائة" && o.hundred !== "مئة") throw new TypeError('hundred must be "مائة" or "مئة"');
  return o.hundred;
}

function genderOption(o) {
  const g = o.gender ?? "m";
  if (g !== "m" && g !== "f") throw new TypeError('gender must be "m" or "f"');
  return g;
}

/**
 * A whole number (0 to 999,999,999,999) in Arabic words.
 * gender: "m" (default) or "f" — the gender of the noun being counted.
 * hundred: "مائة" (default) or "مئة".
 */
export function numberToWords(n, options = {}) {
  n = checkInteger(n);
  const g = genderOption(options);
  const hundred = hundredOption(options);
  if (n === 0) return "صفر";
  const parts = [];
  let rest = n;
  for (let i = 3; i >= 1; i--) {
    const size = 1000 ** i;
    const count = Math.floor(rest / size);
    rest %= size;
    if (count) parts.push(scalePhrase(count, SCALES[i], hundred));
  }
  if (rest) parts.push(below1000(rest, g, hundred));
  return parts.join(" و");
}

// "n of noun": دينار واحد، ديناران، ثلاثة دنانير، أحد عشر ديناراً، مائة دينار.
function countNoun(n, noun, hundred) {
  if (n === 0) return `صفر ${noun.singular}`;
  if (n === 1) return `${noun.singular} ${noun.gender === "f" ? "واحدة" : "واحد"}`;
  if (n === 2) return noun.dual;
  const words = numberToWords(n, { gender: noun.gender, hundred });
  const r = n % 100;
  if (r >= 3 && r <= 10) return `${words} ${noun.plural}`;
  if (r >= 11) return `${words} ${noun.accusative}`;
  return `${construct(words)} ${noun.singular}`;
}

const NOUN_FORMS = ["singular", "dual", "plural", "accusative"];

// A custom currency noun needs every form as text, and gender "m" or "f".
function checkNoun(noun, name) {
  if (!noun || typeof noun !== "object") throw new TypeError(`${name} must be an object`);
  for (const form of NOUN_FORMS) {
    if (typeof noun[form] !== "string" || noun[form] === "") throw new TypeError(`${name}.${form} must be a non-empty string`);
  }
  if (noun.gender !== "m" && noun.gender !== "f") throw new TypeError(`${name}.gender must be "m" or "f"`);
}

function resolveCurrency(currency) {
  if (typeof currency === "string") {
    const c = CURRENCIES[currency.toUpperCase()];
    if (!c) throw new RangeError(`Unknown currency: ${currency}. Known: ${Object.keys(CURRENCIES).join(", ")}`);
    return c;
  }
  if (currency && typeof currency === "object" && currency.unit) {
    const c = { decimals: 0, ...currency };
    if (!Number.isInteger(c.decimals) || c.decimals < 0 || c.decimals > 6) throw new TypeError("decimals must be a whole number from 0 to 6");
    if (c.decimals > 0 && !c.subunit) throw new TypeError("A currency with decimals needs a subunit");
    checkNoun(c.unit, "unit");
    if (c.decimals > 0) checkNoun(c.subunit, "subunit");
    return c;
  }
  throw new TypeError("currency must be a code such as \"JOD\" or a currency object");
}

// Add 1 to a string of digits: "0999" -> "1000".
function incrementDigits(digits) {
  const a = digits.split("");
  let i = a.length - 1;
  while (i >= 0 && a[i] === "9") a[i--] = "0";
  if (i < 0) return "1" + a.join("");
  a[i] = String(Number(a[i]) + 1);
  return a.join("");
}

// A JavaScript number as plain decimal text, using its shortest exact form (1.005 -> "1.005").
function numberText(amount) {
  if (!Number.isFinite(amount)) throw new TypeError(`Not a number: ${amount}`);
  if (Math.abs(amount) > MAX) throw new RangeError(`Amount must be from 0 to ${MAX}: ${amount}`);
  const s = String(amount);
  return /e/i.test(s) ? amount.toFixed(20) : s;
}

// Split an amount into whole units and sub-units as integers.
// Numbers are rounded half up to the currency's decimals (1.005 USD -> 1.01).
// Strings are exact: extra non-zero decimals are an error.
function splitAmount(amount, decimals) {
  let s;
  const isNumber = typeof amount === "number";
  if (isNumber) s = numberText(amount);
  else if (typeof amount === "bigint") s = amount.toString();
  else if (typeof amount === "string") s = plainNumberText(amount, "Not an amount");
  else throw new TypeError(`Not an amount: ${amount}`);
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) throw new TypeError(`Not an amount: ${amount}`);
  if (m[1] && /[1-9]/.test(m[2] + (m[3] ?? ""))) throw new RangeError(`Amount cannot be negative: ${amount}`);
  let int = m[2];
  let frac = m[3] ?? "";
  if (frac.length > decimals) {
    const extra = frac.slice(decimals);
    frac = frac.slice(0, decimals);
    if (isNumber) {
      if (extra[0] >= "5") {
        const up = incrementDigits(int + frac);
        int = up.slice(0, up.length - decimals) || "0";
        frac = up.slice(up.length - decimals);
      }
    } else if (/[^0]/.test(extra)) {
      throw new RangeError(`This currency has ${decimals} decimal places: ${amount}`);
    }
  }
  const whole = checkInteger(int.replace(/^0+(?=\d)/, ""));
  const sub = decimals ? Number(frac.padEnd(decimals, "0")) : 0;
  return [whole, sub];
}

/**
 * A money amount in Arabic words, for cheques and invoices.
 * currency: a code (JOD, SAR, AED, KWD, BHD, QAR, OMR, SYP, LBP, USD) or a currency object.
 * Numbers are rounded half up to the currency's decimals; strings must not have extra non-zero decimals.
 * only: true wraps the result in "فقط ... لا غير".
 * hundred: "مائة" (default) or "مئة".
 */
export function amountToWords(amount, currency, options = {}) {
  const c = resolveCurrency(currency);
  const hundred = hundredOption(options);
  const [whole, sub] = splitAmount(amount, c.decimals);
  let text;
  if (whole === 0 && sub > 0) text = countNoun(sub, c.subunit, hundred);
  else {
    text = countNoun(whole, c.unit, hundred);
    if (sub > 0) text += ` و${countNoun(sub, c.subunit, hundred)}`;
  }
  return options.only === true ? `فقط ${text} لا غير` : text;
}

export { MAX as MAX_NUMBER };
