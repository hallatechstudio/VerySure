import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { URL as NodeURL } from "node:url";
import ts from "typescript";

// Exercise the actual API module with device storage and transport substituted.
// Each sandbox represents a fresh module instance after an app reload.
function client(platform: "android" | "web", savedToken: string | null) {
  const calls: RequestInit[] = [];
  let reads = 0;
  const exports: Record<string, any> = {};
  const source = readFileSync(
    new NodeURL("../src/api.ts", import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === "react-native") return { Platform: { OS: platform } };
      if (name === "expo-secure-store")
        return {
          async getItemAsync() {
            reads++;
            return savedToken;
          },
          async setItemAsync(_key: string, value: string) {
            savedToken = value;
          },
          async deleteItemAsync() {
            savedToken = null;
          },
        };
      throw new Error(`Unexpected dependency: ${name}`);
    },
    process: { env: {} },
    window: { location: { pathname: "/admin" } },
    URL,
    FormData,
    AbortController,
    setTimeout,
    clearTimeout,
    async fetch(_url: string, init: RequestInit) {
      calls.push(init);
      return new Response(JSON.stringify({ ok: true }));
    },
  });
  return {
    api: exports.api,
    saveSession: exports.saveSession,
    calls,
    reads: () => reads,
  };
}

test("native writes restore the saved token after module reload and omit browser cookies", async () => {
  const native = client("android", "saved-native-session");
  await native.api("/api/services/checkout", "POST", {
    idempotencyKey: "mobile-retry-key",
  });
  assert.equal(
    (native.calls[0].headers as Record<string, string>).Authorization,
    "Bearer saved-native-session",
  );
  assert.equal(
    (native.calls[0].headers as Record<string, string>)["X-Client-Type"],
    "native",
  );
  assert.equal(native.calls[0].credentials, "omit");
  await native.api("/api/services/catalog");
  assert.equal(native.reads(), 1);
  await native.saveSession();
  await native.api("/api/services/checkout", "POST", {});
  assert.equal(
    (native.calls[2].headers as Record<string, string>).Authorization,
    undefined,
  );
  assert.equal(native.calls[2].credentials, "omit");
});

test("web writes retain cookie authentication and do not access native secure storage", async () => {
  const web = client("web", "native-token-must-not-be-used");
  await web.api("/api/profile", "PATCH", { name: "User" });
  assert.equal(web.calls[0].credentials, "include");
  assert.equal(
    (web.calls[0].headers as Record<string, string>).Authorization,
    undefined,
  );
  assert.equal(web.reads(), 0);
});
