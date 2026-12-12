import { test } from "node:test";
import assert from "node:assert/strict";
import { invitationEmail, otpEmail } from "../src/emails.js";
test("Branded account emails have plain-text fallbacks and escape untrusted names", () => {
  const invite = invitationEmail({
    to: "invitee@example.test",
    name: '<script>alert("x")</script>',
    inviter: "Owner <img src=x>",
    role: "SON officer",
    url: "https://app.example.test/accept-invite#token=" + "a".repeat(64),
    expiresAt: new Date("2030-01-02T12:00:00Z"),
  });
  assert.match(invite.html, /role="presentation"/);
  assert.match(invite.html, /#C42121/);
  assert.match(invite.html, /&lt;script&gt;/);
  assert.ok(!invite.html.includes("<script>"));
  assert.ok(!invite.html.includes("<img src=x>"));
  assert.match(invite.text, /SON officer/);
  assert.match(invite.text, /2030/);
  assert.match(
    invite.text,
    /https:\/\/app\.example\.test\/accept-invite#token=/,
  );
  assert.match(invite.text, /No password is included/);
  const otp = otpEmail("recipient@example.test", "123456");
  assert.match(otp.html, /123456/);
  assert.match(otp.text, /five minutes/);
  assert.match(otp.text, /Never share/);
});
