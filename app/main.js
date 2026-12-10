// Screens and events. The address after "#" says which screen is open.

import { h } from "./dom.js";
import { today, daysBetween, showDate } from "./dates.js";
import { t, errorText } from "./i18n.js";
import { DECIMALS, InputError, formatMoney, parseDecimal, plain, trimmed, readBack } from "./money.js";
import {
  computeTotals, statusOf, overdueList, owedByCurrency, nextNumber, newDocument, copyDocument, quoteToInvoice, invoicesFromQuote,
} from "./model.js";
import {
  MAX_FILE_BYTES, STORAGE_KEY, createStore, defaultState, parseBackup, mergeStates,
  applyEdit, applySettings, exportBackup, removePayment,
} from "./store.js";
import { documentSheet } from "./sheet.js";
import { lineToForm, lineFromForm, checkRequired } from "./form.js";
import { reminderText, mailtoLink, calendarFile } from "./share.js";

const el = (...args) => h(document, ...args);
const main = document.getElementById("main");
const nav = document.getElementById("nav");
const notice = document.getElementById("notice");
const browserLang = navigator.language?.startsWith("ar") ? "ar" : "en";

let store;
let state = defaultState(browserLang);
let editing = null; // { doc, lines, isNew, proposed, quoteId } while the editor is open
let pending = null; // a new document prepared by "duplicate" or "create invoice"
let settingsForm = null; // what is typed in the settings, kept while the screen is drawn again
let dirty = false;
let filter = "all";
let shownHash = location.hash;

const ui = () => state.settings.uiLang;
const L = (key, values) => t(ui(), key, values);
const newId = () => crypto.randomUUID();
const bdi = (value) => el("bdi", { dir: "ltr" }, value);
const money = (minor, currency) => bdi(`${formatMoney(minor, currency)} ${currency}`);

function say(message, isError = false) {
  notice.textContent = message;
  notice.className = isError ? "notice error" : "notice";
}

/** Run an action and show its error instead of failing silently. */
function attempt(action) {
  try {
    action();
    return true;
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    say(errorText(ui(), error), true);
    return false;
  }
}

function change(mutate) {
  return attempt(() => {
    state = store.update(mutate);
  });
}

function go(hash) {
  if (location.hash === hash || (hash === "#" && location.hash === "")) render();
  else location.hash = hash;
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = el("a", { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const button = (key, onclick, cls = "") => el("button", { type: "button", class: cls, onclick }, L(key));
const link = (key, href, cls = "") => el("a", { href, class: cls }, L(key));
const field = (key, control) => el("label", { class: "field" }, el("span", {}, L(key)), control);
const input = (value, oninput, props = {}) => el("input", { ...props, value, oninput: (e) => oninput(e.target.value) });
const textarea = (value, oninput, rows, maxlength) =>
  el("textarea", { rows, maxlength, dir: "auto", value, oninput: (e) => oninput(e.target.value) });
const select = (value, options, onchange) =>
  el("select", { onchange: (e) => onchange(e.target.value) },
    options.map(([v, label]) => el("option", { value: v, selected: v === value }, label)));
const badge = (status) => el("span", { class: `badge ${status}` }, L(status));
const currencies = () => Object.keys(DECIMALS).map((c) => [c, c]);
const languages = [["ar", "العربية"], ["en", "English"]];
const digitStyles = () => [["latin", L("latinDigits")], ["arabic", L("arabicDigits")]];

// ---------- home ----------

function documentTable(rows, date) {
  return el("div", { class: "scroll" }, el("table", { class: "grid" },
    el("thead", {}, el("tr", {}, ["number", "client", "issueDate", "total", "balance", "statusLabel"].map((k) => el("th", {}, L(k))))),
    el("tbody", {}, rows.map((doc) => {
      const totals = computeTotals(doc);
      return el("tr", {},
        el("td", {}, el("a", { href: `#view/${doc.id}` }, bdi(doc.number))),
        el("td", {}, el("bdi", {}, doc.client.name)),
        el("td", {}, bdi(showDate(doc.issueDate))),
        el("td", {}, money(totals.total, doc.currency)),
        el("td", {}, doc.kind === "invoice" ? money(totals.balance, doc.currency) : ""),
        el("td", {}, badge(statusOf(doc, date, totals))));
    }))));
}

function homeView() {
  const date = today();
  const owed = Object.entries(owedByCurrency(state.documents, date));
  const late = overdueList(state.documents, date);
  const docs = state.documents
    .filter((d) => filter === "all" || d.kind === filter)
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number));
  const backupWarning = state.documents.length === 0 ? null
    : !state.lastExport ? "backupNever"
    : daysBetween(state.lastExport, date) > 30 ? "backupOld" : null;

  return [
    backupWarning && el("p", { class: "warn" }, L(backupWarning), " ", link("settings", "#settings")),
    owed.length > 0 && el("section", { class: "cards" }, owed.map(([currency, row]) =>
      el("div", { class: "card" },
        el("h3", {}, bdi(currency)),
        el("p", {}, `${L("owed")}: `, el("strong", {}, money(row.owed, currency))),
        el("p", { class: row.overdue > 0n ? "late" : "" }, `${L("overdueAmount")}: `, el("strong", {}, money(row.overdue, currency)))))),
    late.length > 0 && el("section", { class: "panel late-panel" },
      el("h2", {}, L("overdueTitle")),
      el("div", { class: "scroll" }, el("table", { class: "grid" },
        el("thead", {}, el("tr", {}, ["number", "client", "balance", "daysLate", "lastReminder"].map((k) => el("th", {}, L(k))), el("th", {}))),
        el("tbody", {}, late.map(({ doc, totals, days }) => el("tr", {},
          el("td", {}, el("a", { href: `#view/${doc.id}` }, bdi(doc.number))),
          el("td", {}, el("bdi", {}, doc.client.name)),
          el("td", {}, money(totals.balance, doc.currency)),
          el("td", {}, bdi(days)),
          el("td", {}, doc.reminders.length ? bdi(showDate(doc.reminders.at(-1))) : L("none")),
          el("td", {}, link("remind", `#view/${doc.id}`, "button")))))))),
    el("section", { class: "panel" },
      el("div", { class: "toolbar" },
        [["all", "all"], ["invoice", "invoices"], ["quote", "quotes"]].map(([value, key]) =>
          el("button", {
            type: "button", class: filter === value ? "chip on" : "chip", "aria-pressed": String(filter === value),
            onclick: () => { filter = value; render(); },
          }, L(key)))),
      docs.length ? documentTable(docs, date) : el("p", {}, L("empty"))),
  ];
}

// ---------- editor ----------

function openEditor(doc, extra) {
  editing = { doc: structuredClone(doc), lines: doc.lines.map((l) => lineToForm(l, doc.currency)), ...extra };
}

function draftDocument() {
  const { doc, lines } = editing;
  return { ...doc, lines: lines.map((l) => lineFromForm(l, doc.currency)) };
}

/** Save; if the data was changed elsewhere in the meantime, ask before writing over it. */
function saveAsking(mutate) {
  const run = (overwrite) => (state = store.update((fresh) => mutate(fresh, overwrite)));
  try {
    run(false);
  } catch (error) {
    if (error.code !== "changed" || !confirm(L("confirmOverwrite"))) throw error;
    run(true);
  }
}

function saveEditor() {
  attempt(() => {
    const draft = draftDocument();
    checkRequired(draft);
    const { isNew, proposed, quoteId, doc } = editing;
    let id;
    saveAsking((fresh, overwrite) => {
      id = applyEdit(fresh, draft, { isNew, proposed, quoteId, base: doc.updatedAt, overwrite }).id;
    });
    dirty = false;
    editing = null;
    go(`#view/${id}`);
  });
}

function editorView() {
  const { doc } = editing;
  const set = (target, key) => (value) => {
    target[key] = value;
    dirty = true;
    refresh();
  };
  const totalsBox = el("div", { class: "live", "aria-live": "polite" });
  const amounts = [];
  const readBacks = []; // shows how an amount with a thousands separator was understood

  function refresh() {
    let totals = null;
    let problem = "";
    try {
      totals = computeTotals({ ...draftDocument(), payments: [] });
    } catch (error) {
      problem = errorText(ui(), error);
    }
    for (const update of readBacks) update();
    amounts.forEach((cell, i) => (cell.textContent = totals ? formatMoney(totals.lines[i].net, doc.currency) : "-"));
    totalsBox.replaceChildren(totals
      ? el("p", {},
          `${L("subtotal")}: `, money(totals.gross, doc.currency), " · ",
          `${L("totalDiscount")}: `, money(totals.discount, doc.currency), " · ",
          `${L("tax")}: `, money(totals.tax, doc.currency), " · ",
          el("strong", {}, `${L("total")}: `, money(totals.total, doc.currency)))
      : el("p", { class: "error" }, problem));
  }

  const rows = editing.lines.map((line, i) => {
    const cell = el("bdi", { dir: "ltr" });
    amounts.push(cell);
    const num = (key) => input(line[key], set(line, key), { inputmode: "decimal", dir: "ltr", class: "num", "aria-label": L(key) });
    const amountCell = (key) => {
      const hint = el("bdi", { dir: "ltr", class: "read" });
      readBacks.push(() => (hint.textContent = readBack(line[key], doc.currency)));
      return el("td", {}, num(key), hint);
    };
    return el("tr", {},
      el("td", {}, el("textarea", {
        rows: 1, dir: "auto", maxlength: 500, "aria-label": L("description"), value: line.description,
        oninput: (e) => set(line, "description")(e.target.value),
      })),
      el("td", {}, num("qty")), amountCell("price"), amountCell("discount"), el("td", {}, num("taxRate")),
      el("td", { class: "num" }, cell),
      el("td", {}, el("button", {
        type: "button", class: "ghost", "aria-label": L("removeLine"), title: L("removeLine"),
        disabled: editing.lines.length === 1,
        onclick: () => { editing.lines.splice(i, 1); dirty = true; render(); },
      }, "×")));
  });

  const clients = new Map(state.documents.map((d) => [d.client.name, d.client]));
  // Choosing a saved client fills in the rest of its fields.
  const clientName = el("input", {
    value: doc.client.name, dir: "auto", list: "clients", maxlength: 200,
    oninput: (e) => set(doc.client, "name")(e.target.value),
    onchange: (e) => {
      const known = clients.get(e.target.value);
      if (known) {
        doc.client = { ...known };
        render();
      }
    },
  });
  const clientField = (key, props = {}) => field(key, input(doc.client[key], (v) => set(doc.client, key)(v), { dir: "auto", ...props }));

  const form = el("form", { class: "panel", novalidate: true, onsubmit: (e) => { e.preventDefault(); saveEditor(); } },
    el("h2", {}, L(doc.kind)),
    el("div", { class: "fields" },
      field("number", input(doc.number, set(doc, "number"), { dir: "ltr", maxlength: 40 })),
      field("issueDate", input(doc.issueDate, set(doc, "issueDate"), { type: "date" })),
      field(doc.kind === "quote" ? "validUntil" : "dueDate", input(doc.dueDate, set(doc, "dueDate"), { type: "date" })),
      field("currency", el("select", {
        disabled: doc.payments.length > 0,
        title: doc.payments.length > 0 ? L("currencyHint") : null,
        onchange: (e) => { doc.currency = e.target.value; dirty = true; render(); },
      }, currencies().map(([v, label]) => el("option", { value: v, selected: v === doc.currency }, label)))),
      field("documentLanguage", select(doc.lang, languages, set(doc, "lang"))),
      field("digitStyle", select(doc.digits, digitStyles(), set(doc, "digits")))),
    el("h3", {}, L("client")),
    el("datalist", { id: "clients" }, [...clients.keys()].map((name) => el("option", { value: name }))),
    el("div", { class: "fields" },
      field("name", clientName),
      clientField("email", { dir: "ltr", maxlength: 200 }),
      clientField("phone", { dir: "ltr", maxlength: 60 }),
      clientField("taxId", { dir: "ltr", maxlength: 60 }),
      field("address", textarea(doc.client.address, (v) => set(doc.client, "address")(v), 2, 500))),
    el("h3", {}, L("items")),
    el("div", { class: "scroll" }, el("table", { class: "grid items" },
      el("thead", {}, el("tr", {}, ["description", "qty", "price", "discount", "taxRate", "amount"].map((k) => el("th", {}, L(k))), el("th", {}))),
      el("tbody", {}, rows))),
    button("addLine", () => {
      editing.lines.push({ description: "", qty: "1", price: "", discount: "", taxRate: editing.lines.at(-1)?.taxRate ?? "0" });
      dirty = true;
      render();
    }),
    totalsBox,
    el("div", { class: "fields" },
      field("paymentDetails", textarea(doc.paymentDetails, set(doc, "paymentDetails"), 3, 1000)),
      field("notes", textarea(doc.notes, set(doc, "notes"), 3, 2000))),
    el("div", { class: "toolbar" },
      el("button", { type: "submit", class: "primary" }, L("save")),
      link("cancel", editing.isNew ? "#" : `#view/${doc.id}`, "button")));
  refresh();
  return [form];
}

// ---------- one document ----------

function paymentsPanel(doc, totals, date, patch) {
  const places = DECIMALS[doc.currency];
  const entry = { date, amount: totals.balance ? plain(totals.balance, places) : "" };
  const hint = el("bdi", { dir: "ltr", class: "read" });
  return el("section", { class: "panel no-print" },
    el("h2", {}, L("payments")),
    doc.payments.length > 0 && el("ul", {}, doc.payments.map((p) => el("li", {},
      bdi(showDate(p.date)), " · ", money(p.amount, doc.currency), " ",
      el("button", {
        type: "button", class: "ghost", "aria-label": L("removePayment"), title: L("removePayment"),
        onclick: () => confirm(L("confirmRemovePayment")) && patch((d) => removePayment(d, p.id)),
      }, "×")))),
    totals.balance > 0 && el("form", {
      class: "fields",
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        attempt(() => {
          const amount = parseDecimal(entry.amount, places);
          if (amount <= 0) throw new InputError("number");
          patch((d) => {
            d.payments.push({ id: newId(), date: entry.date, amount });
            d.status = "sent";
          });
        });
      },
    },
      field("paymentDate", input(entry.date, (v) => (entry.date = v), { type: "date" })),
      el("div", {},
        field("amount", input(entry.amount, (v) => {
          entry.amount = v;
          hint.textContent = readBack(v, doc.currency);
        }, { inputmode: "decimal", dir: "ltr" })),
        hint),
      el("button", { type: "submit" }, L("addPayment"))));
}

function reminderPanel(doc, date, patch) {
  const message = reminderText(doc, date);
  const mail = el("a", { class: "button", href: mailtoLink(doc.client.email, message) }, L("openMail"));
  const box = el("textarea", {
    rows: 9, dir: doc.lang === "ar" ? "rtl" : "ltr", "aria-label": L("reminderTitle"), value: message.body,
    oninput: (e) => mail.setAttribute("href", mailtoLink(doc.client.email, { subject: message.subject, body: e.target.value })),
  });
  return el("section", { class: "panel no-print" },
    el("h2", {}, L("reminderTitle")),
    el("p", { class: "muted" }, L("reminderHelp")),
    box,
    el("div", { class: "toolbar" },
      button("copy", async () => {
        try {
          await navigator.clipboard.writeText(box.value);
          say(L("copied"));
        } catch {
          box.select();
        }
      }),
      mail,
      button("markReminded", () => patch((d) => (d.reminders = [...d.reminders.filter((r) => r !== date), date].slice(-100)))),
      button("calendar", () => download(`${doc.number.replace(/[^A-Za-z0-9-]/g, "_")}.ics`, calendarFile(doc), "text/calendar"))),
    doc.reminders.length > 0 && el("p", { class: "muted" }, `${L("lastReminder")}: `, bdi(showDate(doc.reminders.at(-1)))));
}

function documentView(doc) {
  const date = today();
  const totals = computeTotals(doc);
  const status = statusOf(doc, date, totals);
  const isInvoice = doc.kind === "invoice";

  const patch = (mutate) => {
    if (change((fresh) => {
      const target = fresh.documents.find((d) => d.id === doc.id);
      if (!target) throw new InputError("invalidData", "deleted");
      mutate(target);
      target.updatedAt = new Date().toISOString();
    })) {
      say("");
      render();
    }
  };
  const setStatus = (value) => () => patch((d) => (d.status = value));
  const start = (next, extra) => {
    pending = { doc: next, isNew: true, proposed: next.number, ...extra };
    go("#new");
  };

  const actions = el("div", { class: "toolbar no-print" },
    button("print", () => window.print(), "primary"),
    link("edit", `#edit/${doc.id}`, "button"),
    doc.status === "draft" && button("markSent", setStatus("sent")),
    doc.status !== "draft" && !doc.payments.length && button("markDraft", setStatus("draft")),
    !isInvoice && doc.status === "sent" && [button("markAccepted", setStatus("accepted")), button("markDeclined", setStatus("declined"))],
    !isInvoice && doc.status !== "declined" && button("convert", () => {
      const made = invoicesFromQuote(state.documents, doc);
      if (made.length && !confirm(L("confirmReconvert", { number: made.map((d) => d.number).join(", ") }))) return;
      start(quoteToInvoice(doc, state, date, newId()), { quoteId: doc.id });
    }),
    button("duplicate", () => {
      const next = copyDocument(doc, doc.kind, state, date, newId());
      next.number = nextNumber(state, doc.kind, date);
      start(next);
    }),
    isInvoice && doc.status === "sent" && !doc.payments.length
      && button("cancelInvoice", () => confirm(L("confirmCancel")) && setStatus("cancelled")()),
    button("remove", () => {
      if (!confirm(L("confirmDelete", { number: doc.number }))) return;
      if (change((fresh) => (fresh.documents = fresh.documents.filter((d) => d.id !== doc.id)))) go("#");
    }, "danger"));

  document.title = doc.number; // the file name a browser proposes for the PDF
  return [
    el("div", { class: "toolbar no-print" }, link("cancel", "#", "button"), badge(status)),
    actions,
    documentSheet(document, doc),
    isInvoice && (doc.status === "sent" || doc.status === "draft") && paymentsPanel(doc, totals, date, patch),
    isInvoice && (status === "sent" || status === "overdue") && totals.balance > 0 && reminderPanel(doc, date, patch),
  ];
}

// ---------- settings and data ----------

async function importFile(event, replace) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > MAX_FILE_BYTES) throw new InputError("fileTooLarge");
    const incoming = parseBackup(await file.text());
    if (replace) {
      if (!confirm(L("confirmReplace"))) return;
      state = store.replace(incoming);
      settingsForm = null;
      dirty = false;
      render();
      say(L("saved"));
    } else {
      const merged = mergeStates(store.load(), incoming);
      if (merged.report.updated && !confirm(L("confirmMerge", merged.report))) return;
      state = store.replace(merged.state);
      settingsForm = null;
      dirty = false;
      render();
      say(L("imported", merged.report));
    }
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    say(errorText(ui(), error), true);
  }
}

const filePicker = (key, replace) =>
  field(key, el("input", { type: "file", accept: ".json,application/json", onchange: (e) => importFile(e, replace) }));

function eraseAll() {
  if (!confirm(L("confirmErase"))) return;
  store.clear();
  settingsForm = null;
  dirty = false;
  state = defaultState(ui());
  go("#");
}

function newSettingsForm() {
  return {
    base: state.settings,
    settings: structuredClone(state.settings),
    tax: trimmed(state.settings.taxRate, 2),
    days: String(state.settings.dueDays),
  };
}

function settingsView() {
  // Keep what is typed when the screen is drawn again; otherwise show what is stored.
  if (!settingsForm || !dirty) settingsForm = newSettingsForm();
  const form = settingsForm;
  const { settings } = form;
  const set = (target, key) => (value) => {
    target[key] = value;
    dirty = true;
  };
  const seller = (key, props = {}) => field(key, input(settings.seller[key], set(settings.seller, key), { dir: "auto", ...props }));

  return [
    el("form", {
      class: "panel",
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        attempt(() => {
          settings.taxRate = parseDecimal(form.tax, 2);
          settings.dueDays = parseDecimal(form.days, 0);
          if (settings.taxRate > 10000) throw new InputError("taxRate");
          saveAsking((fresh, overwrite) => applySettings(fresh, settings, form.base, overwrite));
          settingsForm = null;
          dirty = false;
          render();
          say(L("saved"));
        });
      },
    },
      el("h2", {}, L("yourDetails")),
      el("div", { class: "fields" },
        seller("name", { maxlength: 200 }),
        seller("email", { dir: "ltr", maxlength: 200 }),
        seller("phone", { dir: "ltr", maxlength: 60 }),
        seller("taxId", { dir: "ltr", maxlength: 60 }),
        field("address", textarea(settings.seller.address, set(settings.seller, "address"), 2, 500)),
        field("paymentDetails", textarea(settings.paymentDetails, set(settings, "paymentDetails"), 3, 1000))),
      el("h2", {}, L("defaults")),
      el("div", { class: "fields" },
        field("currency", select(settings.currency, currencies(), set(settings, "currency"))),
        field("taxRate", input(form.tax, set(form, "tax"), { inputmode: "decimal", dir: "ltr" })),
        field("dueDays", input(form.days, set(form, "days"), { inputmode: "numeric", dir: "ltr" })),
        field("documentLanguage", select(settings.lang, languages, set(settings, "lang"))),
        field("digitStyle", select(settings.digits, digitStyles(), set(settings, "digits")))),
      el("div", { class: "toolbar" }, el("button", { type: "submit", class: "primary" }, L("save")))),
    el("section", { class: "panel" },
      el("h2", {}, L("data")),
      el("p", { class: "muted" }, L("exportHelp")),
      el("div", { class: "toolbar" }, button("exportData", () => {
        attempt(() => {
          state = exportBackup(store, today(), (name, content) => download(name, content, "application/json"));
        });
      })),
      el("div", { class: "fields" }, filePicker("importMerge", false), filePicker("importReplace", true)),
      el("div", { class: "toolbar" }, button("eraseAll", eraseAll, "danger"))),
  ];
}

// ---------- shell ----------

function brokenView(error) {
  return [el("section", { class: "panel" },
    el("h2", {}, L("brokenTitle")),
    el("p", {}, errorText(ui(), error)),
    el("p", {}, L("brokenHelp")),
    el("div", { class: "toolbar" },
      button("downloadRaw", () => download(`${STORAGE_KEY}-raw.json`, store.raw(), "application/json"), "primary"),
      button("eraseAll", eraseAll, "danger")),
    filePicker("importReplace", true))];
}

function route() {
  const [screen, id] = location.hash.slice(1).split("/");
  if (screen === "settings") return settingsView();
  if (screen === "new") {
    if (pending) {
      openEditor(pending.doc, pending);
      pending = null;
      dirty = true;
    } else if (!editing?.isNew) {
      const kind = id === "quote" ? "quote" : "invoice";
      const doc = newDocument(kind, state.settings, today(), newId());
      doc.number = nextNumber(state, kind, doc.issueDate);
      openEditor(doc, { isNew: true, proposed: doc.number });
    }
    return editorView();
  }
  if (screen === "view" || screen === "edit") {
    const doc = state.documents.find((d) => d.id === id);
    if (!doc) return [el("p", { class: "panel" }, L("notFound"))];
    if (screen === "view") return documentView(doc);
    if (editing?.doc.id !== doc.id) openEditor(doc, { isNew: false });
    return editorView();
  }
  return homeView();
}

function render() {
  let broken = null;
  const chosen = ui();
  try {
    state = store.load();
  } catch (error) {
    broken = error;
    state = defaultState(chosen);
  }
  const lang = ui();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.title = L("appName");
  document.getElementById("title").textContent = L("appName");
  document.getElementById("footer").textContent = L("localOnly");
  nav.replaceChildren(
    link("home", "#"),
    link("newInvoice", "#new/invoice"),
    link("newQuote", "#new/quote"),
    link("settings", "#settings"),
    button("otherLanguage", () => {
      const next = lang === "ar" ? "en" : "ar";
      if (broken) state.settings.uiLang = next;
      else change((fresh) => (fresh.settings.uiLang = next));
      render();
    }, "ghost"));
  try {
    main.replaceChildren(...(broken ? brokenView(broken) : route()).flat().filter(Boolean));
  } catch (error) {
    console.error(error);
    say(errorText(ui(), error), true);
  }
}

window.addEventListener("hashchange", () => {
  if (location.hash === shownHash) return;
  if (dirty && !confirm(L("confirmLeave"))) {
    location.hash = shownHash;
    return;
  }
  shownHash = location.hash;
  dirty = false;
  editing = null;
  settingsForm = null;
  say("");
  render();
  window.scrollTo(0, 0);
});
window.addEventListener("beforeunload", (e) => dirty && e.preventDefault());
// Another tab changed the data. The editor keeps what is typed; other screens show the new data.
window.addEventListener("storage", () => !editing && render());

try {
  store = createStore(window.localStorage, browserLang);
  store.raw();
  render();
} catch (error) {
  console.error(error);
  say(t(browserLang, "noStorage"), true);
}
