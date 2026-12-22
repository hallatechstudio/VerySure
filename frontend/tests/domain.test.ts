import { verificationLabel } from "../src/domain";
import { verificationProductName } from "../src/domain";
import { test } from "node:test";
import assert from "node:assert/strict";
import { amountToKobo, money } from "../src/domain";
test("wallet form converts naira input to integer kobo with required minimum", () => {
  assert.equal(amountToKobo("100.01", 100), 10001);
  assert.equal(amountToKobo("500"), 50000);
  for (const value of [
    "-1",
    "0",
    "1.001",
    "NaN",
    "",
    "Infinity",
    "999999999999999999",
  ])
    assert.throws(() => amountToKobo(value));
  assert.throws(() => amountToKobo("99.99", 100));
});
test("wallet display preserves kobo precision", () => {
  assert.equal(money(10001), "₦100.01");
  assert.equal(money(0), "₦0.00");
});

test("verification history keeps the saved product name after its live record is removed", () => {
  const check = {
    verdict: "GENUINE",
    productName: "7up",
    productId: undefined,
  } as import("../src/domain").Verification;
  assert.equal(verificationProductName(check, []), "7up");
  assert.equal(
    verificationProductName({ ...check, productName: undefined }, []),
    "Product record unavailable",
  );
  assert.equal(
    verificationProductName(
      { ...check, productName: undefined, verdict: "UNKNOWN" },
      [],
    ),
    "Unconfirmed product",
  );
});

test("verification labels avoid accusations while preserving recorded verdicts", () => {
  assert.equal(verificationLabel("GENUINE"), "Genuine product");
  assert.equal(verificationLabel("FAKE"), "Unconfirmed product");
  assert.equal(verificationLabel("UNKNOWN"), "Unconfirmed product");
  assert.equal(verificationLabel("approved"), "approved");
});
