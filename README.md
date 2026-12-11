# freelancer-invoices

Invoices and quotes for freelancers, in Arabic and English. It runs in your browser, with no server of its own, no account and no tracking.

![The Arabic home screen, right to left: amounts owed in JOD and USD, a table of overdue invoices with a reminder button, and a list of invoices and quotes with their statuses](docs/screenshot.png)

You write an invoice or a quote, print it or save it as PDF, and then follow it. You can see who has not paid, how many days late each invoice is, and when you last reminded the client.

## Quick start

You need [Node.js](https://nodejs.org/) 22 or later for the local server. There are no packages to install and there is no build step. Version 0.1.0 (Git tag `v0.1.0`). The tests run in CI on Ubuntu, Windows and macOS with Node.js 22 and 24.

```bash
git clone https://github.com/malik7mb7/freelancer-invoices.git
cd freelancer-invoices
npm start
```

The server prints this line:

```text
Open http://freelancer-invoices.localhost:8097/
(If your browser cannot open that name, use http://127.0.0.1:8097/ - it keeps separate data.)
```

Open that address in your browser. Press `Ctrl+C` in the terminal to stop the server. You can also start it with `node scripts/serve.mjs`.

The app has its own name and port (8097), so other tools that you run on `127.0.0.1` or `localhost` cannot read its data. The browser keeps the data per address: use the same address and port every time. The server refuses requests for any other address.

If port 8097 is busy, the server prints `Port 8097 is in use. Set the PORT variable to another number.` and stops. Set the `PORT` variable to use another port, and keep using it, because another port has its own, empty storage. In bash:

```bash
PORT=3000 npm start
```

In PowerShell:

```powershell
$env:PORT = "3000"; npm start
```

Do not open `index.html` straight from your disk. The app uses JavaScript modules, so it does not work that way.

## Usage

1. Open **Settings and data**. Enter your name, contact details and payment details. Choose your default currency, tax rate and number of days until due. Press **Save**.
2. Press **New invoice** or **New quote**. Enter the client and the items, then press **Save**.
3. Press **Print or save as PDF**. The page is set to A4. A draft or a cancelled document is printed with a mark that says so. Press **Mark as sent** first to print without it.
4. After **Mark as sent**, an unpaid sent invoice is shown as overdue after its due date.
5. When money arrives, record it under **Payments**. You can record part of the amount.

The button with the other language's name switches the screen between Arabic and English. Each document has its own language and digit style.

### Example

Take a JOD invoice with these two items:

| Item | Quantity | Unit price | Discount | Tax % |
|------|----------|------------|----------|-------|
| Website design | 1 | 850.000 | 0 | 16 |
| Technical support | 12.5 | 15.000 | 7.500 | 16 |

The app shows these amounts:

| Line | Amount (JOD) |
|------|--------------|
| Subtotal | 1,037.500 |
| Total discount | 7.500 |
| Tax 16% | 164.800 |
| Total | 1,194.800 |

When the document language is Arabic, the total is also written in words:

```text
فقط ألف ومائة وأربعة وتسعون ديناراً وثمانمائة فلس لا غير
```

Five days after the due date, the English reminder for this invoice reads:

```text
Dear Acme Trading,

This is a reminder that 1,194.800 JOD is still open on invoice INV-2026-0001, which was due on 15/03/2026 (days overdue: 5).
Please arrange the payment. If you have already paid, please ignore this message.

Thank you,
Sami Design
```

## Features

**Documents**

- Invoices and quotes, with a discount and a tax rate on each line.
- Quantities with up to three decimals.
- Automatic numbers such as `INV-2026-0001` and `QUO-2026-0001`. You can type your own.
- Turn a quote into an invoice. The quote is marked as accepted when you save the invoice.
- Duplicate a document.
- Documents in Arabic (right to left) or English, with `0123456789` or `٠١٢٣٤٥٦٧٨٩` digits.

**Money**

- JOD, KWD, BHD, OMR, SAR, QAR, AED, EGP, USD, EUR, GBP, SYP and LBP.
- Three decimal places for JOD, KWD, BHD and OMR, and two for the others.
- Amounts are stored as whole numbers of the smallest unit. Rounding is half up, per line.
- Use a point for decimals. A comma is only a thousands separator, as in `1,500`. The app shows how it read such an amount.
- The currency of a document cannot change while payments are recorded.
- Totals in different currencies are never added together. There are no exchange rates.

**Follow-up**

- Amounts owed and overdue, per currency.
- A list of overdue invoices with the number of days late.
- A reminder message that you can edit, then copy or open in your mail program.
- A note of the last date you reminded the client.
- A calendar file (`.ics`) for the due date.

## Your data and backups

Your documents are kept in the browser's `localStorage`. The page's Content Security Policy blocks network connections from the app.

Open **Settings and data** to:

- Export a backup as a JSON file.
- Import a backup, either adding to your data or replacing it. A file over 50 MB or with invalid content is rejected, and nothing changes.
- Delete all data from this browser.

Adding a backup to your data works like this:

- New documents are added. If a number is already used, the new one gets `-2` at the end.
- For a document you already have, the newer copy wins. Payments and reminder dates of both copies are kept.
- If the file would change documents you already have, the app asks you first.
- If two copies cannot be combined without changing money, your copy stays as it is. The app tells you how many.
- Your settings are replaced only if you have not changed them yet.

A payment that you removed can come back if the file still has it.

Earlier copies of the app were served on `http://127.0.0.1:8080/`. Data entered there stays at that address. To move it, start the old copy on port 8080 (`PORT=8080 npm start`, then open `http://127.0.0.1:8080/`), export a backup, and import it at the new address.

The home screen warns you if you have never exported a backup, or if the last one is more than 30 days old.

## Hosting

Any static web host can serve the app. Upload `index.html` and the `app/` and `css/` folders, and keep the same layout. A new address starts with no data, so export a backup first and import it there.

## Limits

Please read these before you rely on the app.

- **Your data is not encrypted.** This is true for `localStorage` and for the backup file. The backup contains your clients' details.
- **Data stays in one place.** It belongs to one browser and one address. Another browser, host or port shows different data.
- **Shared addresses share storage.** The browser separates data by origin (scheme, host and port), not by folder. Every page on the same origin can read and change your data. This includes other projects under one `username.github.io` address. Host the app on an origin that you control and that runs nothing else.
- **Data can be lost.** Clearing the browser data deletes it. Export backups often.
- **No sync** between browsers or devices.
- **No automatic reminders.** The page sends nothing by itself. You send the message, or let your calendar remind you with the `.ics` file.
- **Not a certified e-invoice system.** It does not connect to JoFotara or ZATCA. Check which rules apply to your invoices.
- **Amount in words is Arabic only.** It is not shown for EUR or GBP, or on English documents.
- **Limited testing.** The app was tested in headless Chromium on Windows only. Firefox, Safari and phones have not been tried.
- **Injected scripts.** Some antivirus tools add their own scripts to web pages. The app cannot control them.

## FAQ

### Do I need Node.js if the app is on a web host?

No. Node.js is only for the local server and the tests.

### How do I move my data to another computer?

Export a backup on the old computer. Open the app on the new one and import the file.

## Tests

```bash
npm test
```

The end of the output looks like this (the time differs on each run):

```text
ℹ tests 86
ℹ suites 0
ℹ pass 86
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 240.6609
```

## Contributing

Bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start. To report a security problem, see [SECURITY.md](SECURITY.md).

The files in `app/vendor/arabic-kit/` are unchanged copies of arabic-kit v0.1.2, by the same author. A test checks them against the original; see [the vendor README](app/vendor/arabic-kit/README.md).

## License

MIT. See [LICENSE](LICENSE).

Made by [malik7mb7](https://malik7mb7.com/en/).
