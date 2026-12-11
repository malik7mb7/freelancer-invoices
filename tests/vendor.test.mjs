// The vendored arabic-kit files must stay equal to arabic-kit v0.1.2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("../app/vendor/arabic-kit/", import.meta.url);

// sha256 of js/<name> at tag v0.1.2 of https://github.com/malik7mb7/arabic-kit
const UPSTREAM = {
  "text.js": "2b15ee31426e1ddd2f585e987c426d65253710a714056f54512f56ab73200747",
  "words.js": "c90e41ed8d0068863619ea6cabd3cb0f0ac7e27196df6c4791811c21b0a63c1e",
  "currencies.js": "35902e5115cd7fbcbc9bba3c238bdbb88d426b7e547495d32c1d78771bfebd73",
};

// A checkout with Windows line endings or a byte order mark is not an edit.
const read = (name) => readFileSync(new URL(name, DIR), "utf8").replace(/^\u{FEFF}/u, "").replace(/\r\n/g, "\n");

test("every vendored file is listed", () => {
  assert.deepEqual(readdirSync(DIR).filter((f) => f.endsWith(".js")).sort(), Object.keys(UPSTREAM).sort());
});

for (const [name, hash] of Object.entries(UPSTREAM)) {
  test(`app/vendor/arabic-kit/${name} is arabic-kit v0.1.2`, () => {
    assert.equal(createHash("sha256").update(read(name), "utf8").digest("hex"), hash);
  });
}

test("the vendor README names v0.1.2", () => {
  assert.match(read("README.md"), /arabic-kit\]\([^)]*\) v0\.1\.2/);
});
