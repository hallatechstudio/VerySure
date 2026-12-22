import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";
import React from "react";
import { createRequire } from "node:module";
const { renderToStaticMarkup } = createRequire(import.meta.url)(
  "react-dom/server",
) as { renderToStaticMarkup: (element: React.ReactElement) => string };
import ts from "typescript";
import * as domain from "../src/domain";

function renderWallet(transactions: domain.Transaction[] = []) {
  const exports: Record<string, any> = {};
  const user = { id: "910004", role: "manufacturer" };
  const compiled = ts.transpileModule(
    readFileSync(new URL("../src/Wallet.web.tsx", import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    },
  ).outputText;
  runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === "react") return React;
      if (name === "./domain") return domain;
      if (name === "./api")
        return {
          api: async () => {
            throw new Error("Rendering must not call the backend");
          },
        };
      if (name === "./theme") return { C: {}, Icon: () => null };
      if (name === "./store")
        return {
          useStore: () => ({
            user,
            paymentProvider: "paystack",
            manufacturerBatchFeeKobo: 100000,
            state: {
              wallets: { [user.id]: { balanceKobo: 200000 } },
              transactions,
              payments: ["pending", "cancelled", "settled"].map((status) => ({
                id: `private-${status}-reference`,
                userId: user.id,
                status,
                amountKobo: 50000,
                provider: "paystack",
              })),
            },
          }),
        };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  return renderToStaticMarkup(React.createElement(exports.Wallet));
}

test("web wallet keeps uncompleted checkouts and private references out of transaction history", () => {
  const html = renderWallet();
  assert.match(html, /No transactions yet/);
  assert.match(html, /Continue to payment/);
  assert.doesNotMatch(
    html,
    /private-|VERYSURE ID|Payment created|Payment amount does not match|PENDING/,
  );
});

test("web wallet renders only owned nonzero ledger movements with readable labels", () => {
  const base = {
    userId: "910004",
    date: "2026-12-17T12:00:00Z",
    note: "sensitive-reference-123",
  };
  const html = renderWallet([
    { ...base, id: "private-topup", type: "topup", amountKobo: 300000 },
    { ...base, id: "private-charge", type: "charge", amountKobo: -100000 },
    { ...base, id: "private-zero", type: "topup", amountKobo: 0 },
    {
      ...base,
      id: "private-foreign",
      userId: "999999",
      type: "topup",
      amountKobo: 999900,
    },
  ]);
  assert.match(html, /Wallet funding/);
  assert.match(html, /Batch activation/);
  assert.doesNotMatch(
    html,
    /No transactions yet|sensitive-reference|private-topup|private-charge|9,999/,
  );
  assert.equal(
    (html.match(/<tbody>.*?<\/tbody>/s)![0].match(/<tr>/g) || []).length,
    2,
  );
});
