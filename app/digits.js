// Copied from arabic-kit 0.1.0 (MIT, malik7mb7): the two digit helpers of js/text.js.
const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits to 0-9. Other characters stay as they are. */
export function toLatinDigits(text) {
  return String(text).replace(/[٠-٩۰-۹]/g, (d) => {
    const i = ARABIC_INDIC.indexOf(d);
    return String(i >= 0 ? i : PERSIAN.indexOf(d));
  });
}

/** 0-9 to Arabic-Indic digits (٠-٩). */
export function toArabicDigits(text) {
  return String(text).replace(/[0-9]/g, (d) => ARABIC_INDIC[d]);
}

