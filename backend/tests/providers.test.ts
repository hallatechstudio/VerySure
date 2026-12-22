import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { config } from "../src/config.js";
import { deliverOtp } from "../src/providers.js";

test("Zoho CPaaS delivers OTPs over HTTPS without exposing provider errors", async () => {
  const original = { ...config };
  Object.assign(config, {
    OTP_PROVIDER: "zoho",
    ZOHO_CPAAS_API_KEY: "test-only-zoho-key",
    ZOHO_FROM: "Verysure <sender@example.test>",
  });
  let failing = false;
  const requests: { url: string; init?: RequestInit }[] = [];
  const request = mock.method(
    globalThis,
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      if (failing)
        return new Response("Sensitive Zoho error test-only-zoho-key", {
          status: 503,
        });
      return new Response(JSON.stringify({ status: "success" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  try {
    assert.deepEqual(await deliverOtp("recipient@example.test", "123456"), {});
    assert.equal(requests[0]?.url, "https://cpaas.zoho.com/v1.1/pm/email");
    const headers = new Headers(requests[0]?.init?.headers);
    assert.equal(
      headers.get("Authorization"),
      "Zoho-enczapikey test-only-zoho-key",
    );
    const payload = JSON.parse(String(requests[0]?.init?.body));
    assert.equal(payload.From, "Verysure <sender@example.test>");
    assert.equal(payload.To, "recipient@example.test");
    assert.match(payload.HtmlBody, /123456/);
    assert.equal(payload.Subject, "Your Verysure verification code");

    failing = true;
    await assert.rejects(
      deliverOtp("recipient@example.test", "654321"),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(
          error.message,
          "The verification code could not be delivered. Please try again.",
        );
        assert.ok(!error.message.includes("test-only-zoho-key"));
        return true;
      },
    );
    assert.equal(requests.length, 2);
  } finally {
    request.mock.restore();
    Object.assign(config, original);
  }
});
