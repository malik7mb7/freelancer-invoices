# Changelog

All notable changes to freelancer-invoices are listed here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-11

### Added

- Invoices and quotes in Arabic and English, with 13 currencies and exact money arithmetic.
- Total in Arabic words, part payments, overdue list, reminder text and calendar file.
- Print or save as PDF, with a mark on drafts and cancelled documents.
- Export and import of the data as a JSON file, either merged or replaced. A merge reads the stored data again after you answer, so a document saved in another tab is not overwritten. Invoices and quotes are numbered separately, and a reminder in Arabic-Indic digits uses them for every number.
- Local server on its own address, `http://freelancer-invoices.localhost:8097/` (or `127.0.0.1:8097`), so other local tools do not share the browser storage. Other Host headers are refused. A busy port prints one plain line instead of a stack trace.
- The digit, words and currency code is an unchanged copy of arabic-kit v0.1.2 in `app/vendor/arabic-kit/`, checked against the sha256 of the original.
- Arabic interface: the status of a sent document is «مرسلة», as the other statuses, and the button reads «تحديد كمرسلة».
- CI on Ubuntu, Windows and macOS with Node.js 22 and 24, and the README checker of repo-starter 0.1.1.
