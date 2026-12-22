import { config } from "./config.js";
import { ApiError } from "./security.js";
import type { EmailMessage } from "./emails.js";
export type EmailProvider = "zoho" | "resend";
export function invitationMailProvider(): EmailProvider | undefined {
  if (config.EMAIL_PROVIDER === "disabled") return;
  const zohoReady = !!(config.ZOHO_CPAAS_API_KEY && config.ZOHO_FROM);
  const resendReady = !!(config.RESEND_API_KEY && config.OTP_FROM);
  const selected =
    config.EMAIL_PROVIDER ||
    (config.OTP_PROVIDER !== "demo" ? config.OTP_PROVIDER : undefined);
  if (selected === "zoho") return zohoReady ? "zoho" : undefined;
  if (selected === "resend") return resendReady ? "resend" : undefined;
  return zohoReady ? "zoho" : resendReady ? "resend" : undefined;
}
export async function sendEmail(
  message: EmailMessage,
  provider: EmailProvider | undefined,
  failure = "The email could not be delivered. Check the email configuration and try again.",
) {
  if (!provider)
    throw new ApiError(
      503,
      "Email invitations are not configured. Configure Zoho CPaaS or Resend first.",
    );
  if (provider === "zoho") {
    if (!config.ZOHO_CPAAS_API_KEY || !config.ZOHO_FROM)
      throw new ApiError(503, "Zoho CPaaS email configuration is incomplete.");
    try {
      const response = await fetch("https://cpaas.zoho.com/v1.1/pm/email", {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Zoho-enczapikey ${config.ZOHO_CPAAS_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          From: config.ZOHO_FROM,
          To: message.to,
          Subject: message.subject,
          HtmlBody: message.html,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error("Zoho CPaaS rejected the email.");
    } catch {
      throw new ApiError(502, failure);
    }
    return;
  }
  if (!config.RESEND_API_KEY || !config.OTP_FROM)
    throw new ApiError(503, "Resend email configuration is incomplete.");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.OTP_FROM,
        ...message,
        to: [message.to],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Email rejected");
  } catch {
    throw new ApiError(502, failure);
  }
}
