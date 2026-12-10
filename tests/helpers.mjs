// Shared test data and a tiny stand-in for the DOM.

import { defaultState } from "../app/store.js";

export function sampleDoc(extra = {}) {
  return {
    id: "doc-1",
    kind: "invoice",
    number: "INV-2026-0001",
    lang: "ar",
    digits: "latin",
    currency: "JOD",
    issueDate: "2026-03-01",
    dueDate: "2026-03-15",
    status: "sent",
    seller: { name: "سامي للتصميم", address: "عمّان", email: "sami@example.com", phone: "", taxId: "" },
    client: { name: "مؤسسة الريادة", address: "", email: "client@example.com", phone: "", taxId: "" },
    lines: [
      { description: "تصميم موقع", qty: 1000, price: 850000, discount: 0, taxRate: 1600 },
      { description: "دعم فني", qty: 12500, price: 15000, discount: 7500, taxRate: 1600 },
    ],
    notes: "",
    paymentDetails: "",
    payments: [],
    reminders: [],
    quoteNumber: "",
    updatedAt: "2026-03-01T10:00:00.000Z",
    ...extra,
  };
}

export const sampleState = (...documents) => ({ ...defaultState("ar"), documents });

export function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

class Node {
  constructor(tag, text) {
    this.tag = tag;
    this.text = text;
    this.children = [];
    this.attributes = {};
  }
  setAttribute(k, v) { this.attributes[k] = v; }
  addEventListener() {}
  appendChild(child) { this.children.push(child); return child; }
  get textContent() { return this.tag === "#text" ? this.text : this.children.map((c) => c.textContent).join(""); }
  all(tag) { return [...(this.tag === tag ? [this] : []), ...this.children.flatMap((c) => c.all(tag))]; }
}

export const fakeDom = {
  createElement: (tag) => new Node(tag),
  createTextNode: (text) => new Node("#text", text),
};
