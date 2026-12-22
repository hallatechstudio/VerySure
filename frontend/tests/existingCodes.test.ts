import { test } from "node:test";
import assert from "node:assert/strict";
import { parseExistingQrCodes } from "../src/existingCodes";
test("existing QR import preserves leading zeroes, case, punctuation and significant spaces", () => {
  assert.deepEqual(
    parseExistingQrCodes(
      "000012345678\r\nhttps://labels.example/Item/AbC?a=1,b=2\n BRAND-001 ",
    ),
    ["000012345678", "https://labels.example/Item/AbC?a=1,b=2", " BRAND-001 "],
  );
});
test("one-column CSV handles BOM, quoted commas, escaped quotes and a code header", () => {
  assert.deepEqual(
    parseExistingQrCodes(
      '\uFEFFcode\r\n"0000007"\r\n"https://labels.example/Item/AbC?a=1,b=2"\r\n"QR-""quoted"""\r\n',
      "csv",
    ),
    ["0000007", "https://labels.example/Item/AbC?a=1,b=2", 'QR-"quoted"'],
  );
});
test("invalid or ambiguous import lists fail instead of silently changing code identities", () => {
  for (const [text, format] of [
    ["same\nsame", "text"],
    ["code,product\n123,water", "csv"],
    ['code\n"unclosed', "csv"],
    ['code\n"abc"tail', "csv"],
    ['code\n"line\nbreak"', "csv"],
    ["bad\u0000code", "text"],
    ["x".repeat(2049), "text"],
  ] as const)
    assert.throws(() => parseExistingQrCodes(text, format));
  assert.throws(() => parseExistingQrCodes("x".repeat(1024 * 1024 + 1)));
  assert.throws(() =>
    parseExistingQrCodes(
      Array.from({ length: 100001 }, (_, i) => `ITEM-${i}`).join("\n"),
    ),
  );
});
test("blank lists remain empty and 5000 unique existing values can be imported", () => {
  assert.deepEqual(parseExistingQrCodes("\n  \n"), []);
  assert.equal(
    parseExistingQrCodes(
      Array.from({ length: 5000 }, (_, i) => `ITEM-${i}`).join("\n"),
    ).length,
    5000,
  );
});

test("code lists can exceed the old 5000-value limit", () => {
  const values = Array.from({length:6001},(_,i)=>`CARTON-${i}`);
  assert.equal(parseExistingQrCodes(values.join("\n")).length,6001);
});
