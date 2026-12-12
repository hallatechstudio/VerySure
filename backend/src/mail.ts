import nodemailer from "nodemailer";
import { config } from "./config.js";
import { ApiError } from "./security.js";
import type { EmailMessage } from "./emails.js";
export function invitationMailProvider(): "smtp" | "resend" | undefined {
  if (config.EMAIL_PROVIDER === "disabled") return;
  const smtpReady = !!(
    config.SMTP_HOST &&
    config.SMTP_USER &&
    config.SMTP_PASS &&
    config.MAIL_FROM
  );
  const resendReady = !!(config.RESEND_API_KEY && config.OTP_FROM);
  const selected =
    config.EMAIL_PROVIDER ||
    (config.OTP_PROVIDER !== "demo" ? config.OTP_PROVIDER : undefined);
  if (selected)
    return selected === "smtp"
      ? smtpReady
        ? "smtp"
        : undefined
      : resendReady
        ? "resend"
        : undefined;
  return smtpReady ? "smtp" : resendReady ? "resend" : undefined;
}
export async function sendEmail(
  message: EmailMessage,
  provider: "smtp" | "resend" | undefined,
  failure = "The email could not be delivered. Check the email configuration and try again.",
) {
  if (!provider)
    throw new ApiError(
      503,
      "Email invitations are not configured. Configure SMTP or Resend first.",
    );
  if (provider === "smtp") {
    if (
      !config.SMTP_HOST ||
      !config.SMTP_USER ||
      !config.SMTP_PASS ||
      !config.MAIL_FROM
    )
      throw new ApiError(503, "SMTP email configuration is incomplete.");
    const transport = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      requireTLS: true,
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      logger: false,
      debug: false,
    });
    try {
      const result = await transport.sendMail({
        from: config.MAIL_FROM,
        ...message,
      });
      if (!result.accepted?.length) throw new Error("Recipient not accepted");
    } catch {
      throw new ApiError(502, failure);
    } finally {
      transport.close();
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
