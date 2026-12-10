// Copied from arabic-kit 0.1.0 (MIT, malik7mb7): js/currencies.js. Fix bugs there first, then copy again.
// Currencies of Jordan, the Levant and the Gulf, plus the US dollar.
// Each noun has: singular, dual, plural (for 3-10), accusative (for 11-99) and gender.

const noun = (singular, dual, plural, accusative, gender = "m") => ({ singular, dual, plural, accusative, gender });

const DINAR = noun("دينار", "ديناران", "دنانير", "ديناراً");
const FILS = noun("فلس", "فلسان", "فلوس", "فلساً");
const RIYAL = noun("ريال", "ريالان", "ريالات", "ريالاً");
const DIRHAM = noun("درهم", "درهمان", "دراهم", "درهماً");
const LIRA = noun("ليرة", "ليرتان", "ليرات", "ليرة", "f");
const PIASTRE = noun("قرش", "قرشان", "قروش", "قرشاً");

export const CURRENCIES = Object.freeze({
  JOD: { name: "دينار أردني", decimals: 3, unit: DINAR, subunit: FILS },
  KWD: { name: "دينار كويتي", decimals: 3, unit: DINAR, subunit: FILS },
  BHD: { name: "دينار بحريني", decimals: 3, unit: DINAR, subunit: FILS },
  OMR: { name: "ريال عماني", decimals: 3, unit: RIYAL, subunit: noun("بيسة", "بيستان", "بيسات", "بيسة", "f") },
  SAR: { name: "ريال سعودي", decimals: 2, unit: RIYAL, subunit: noun("هللة", "هللتان", "هللات", "هللة", "f") },
  QAR: { name: "ريال قطري", decimals: 2, unit: RIYAL, subunit: DIRHAM },
  AED: { name: "درهم إماراتي", decimals: 2, unit: DIRHAM, subunit: FILS },
  SYP: { name: "ليرة سورية", decimals: 2, unit: LIRA, subunit: PIASTRE },
  LBP: { name: "ليرة لبنانية", decimals: 2, unit: LIRA, subunit: PIASTRE },
  USD: { name: "دولار أمريكي", decimals: 2, unit: noun("دولار", "دولاران", "دولارات", "دولاراً"), subunit: noun("سنت", "سنتان", "سنتات", "سنتاً") },
});
