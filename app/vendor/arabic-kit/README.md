# Vendored from arabic-kit

These files are byte-for-byte copies of [arabic-kit](https://github.com/malik7mb7/arabic-kit) v0.1.2 (`js/`, MIT, by malik7mb7), so the app runs without packages or a build step. Nothing was changed.

| File | Used for | sha256 at arabic-kit v0.1.2 |
|---|---|---|
| `text.js` | Arabic-Indic digits to 0-9 and back (`toLatinDigits`, `toArabicDigits`) | `2b15ee31426e1ddd2f585e987c426d65253710a714056f54512f56ab73200747` |
| `words.js` | The total in Arabic words (`amountToWords`) | `c90e41ed8d0068863619ea6cabd3cb0f0ac7e27196df6c4791811c21b0a63c1e` |
| `currencies.js` | Currency nouns for the words (`CURRENCIES`) | `35902e5115cd7fbcbc9bba3c238bdbb88d426b7e547495d32c1d78771bfebd73` |

`tests/vendor.test.mjs` checks these hashes, so an edit here fails the tests. Fix bugs in arabic-kit first, then copy again. Changes for this app belong in `app/money.js`.

To update: copy the three files from a newer arabic-kit tag (`git show vX.Y.Z:js/words.js`), put the new hashes in `tests/vendor.test.mjs` and in this file, and run `npm test`.
