// Reminder messages, mail links and calendar files. Nothing here sends anything.

import { addDays, daysBetween, showDate } from "./dates.js";
import { toArabicDigits } from "./vendor/arabic-kit/text.js";
import { formatMoney } from "./money.js";
import { computeTotals } from "./model.js";

/** A reminder in the document's language, for the user to read and send. */
export function reminderText(doc, date) {
  const amount = `${formatMoney(computeTotals(doc).balance, doc.currency, doc.digits)} ${doc.currency}`;
  // The date and the day count use the document's digits too, like the amount.
  const digits = (s) => (doc.digits === "arabic" ? toArabicDigits(s) : s);
  const late = daysBetween(doc.dueDate, date);
  const lateText = digits(String(late));
  const due = digits(showDate(doc.dueDate));
  const ar = doc.lang === "ar";
  const subject = ar ? `تذكير بالدفع: الفاتورة ${doc.number}` : `Payment reminder: invoice ${doc.number}`;
  const when = late > 0
    ? (ar ? `وكان تاريخ استحقاقها ${due} (عدد أيام التأخير: ${lateText}).` : `was due on ${due} (days overdue: ${lateText}).`)
    : (ar ? `وتاريخ استحقاقها ${due}.` : `is due on ${due}.`);
  const body = ar
    ? [
        `السيد/السيدة ${doc.client.name} المحترم،`,
        "",
        `نود تذكيركم بأن المبلغ المتبقي من الفاتورة رقم ${doc.number} هو ${amount}، ${when}`,
        "نرجو التكرم بالدفع، وإن كان الدفع قد تم فنرجو تجاهل هذه الرسالة.",
        "",
        "مع الشكر والتقدير،",
        doc.seller.name,
      ]
    : [
        `Dear ${doc.client.name},`,
        "",
        `This is a reminder that ${amount} is still open on invoice ${doc.number}, which ${when}`,
        "Please arrange the payment. If you have already paid, please ignore this message.",
        "",
        "Thank you,",
        doc.seller.name,
      ];
  return { subject, body: body.join("\n").trim() };
}

/** A mailto: link. The address is encoded so that it cannot add headers of its own. */
export function mailtoLink(address, { subject, body }) {
  const to = /^[^\s@?&#]+@[^\s@?&#]+$/.test(address) ? encodeURIComponent(address).replace(/%40/g, "@") : "";
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`;
}

const icsText = (s) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");

// iCalendar lines are at most 75 bytes; longer ones continue on a line that starts with a space.
function fold(line) {
  const encoder = new TextEncoder();
  let out = "";
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > 75) {
      out += "\r\n ";
      size = 1;
    }
    out += ch;
    size += n;
  }
  return out;
}

/** An all-day calendar event on the due date, so the user's calendar can remind them. */
export function calendarFile(doc, now = new Date()) {
  const day = (d) => d.replace(/-/g, "");
  const { subject } = reminderText(doc, doc.dueDate);
  const amount = `${formatMoney(computeTotals(doc).balance, doc.currency)} ${doc.currency}`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//malik7mb7//freelancer-invoices//EN",
    "BEGIN:VEVENT",
    `UID:${doc.id}@freelancer-invoices`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART;VALUE=DATE:${day(doc.dueDate)}`,
    `DTEND;VALUE=DATE:${day(addDays(doc.dueDate, 1))}`,
    `SUMMARY:${icsText(subject)}`,
    `DESCRIPTION:${icsText(`${doc.client.name} - ${amount}`)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(subject)}`,
    "TRIGGER:PT9H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}
