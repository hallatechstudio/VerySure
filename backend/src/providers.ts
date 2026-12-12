import { config } from "./config.js";
import { ApiError } from "./security.js";
import { sendEmail } from "./mail.js";
import { otpEmail } from "./emails.js";
import { initializePaystack } from "./paystack.js";
export async function deliverOtp(email: string, otp: string) {
  if (config.OTP_PROVIDER === "demo") return { demoCode: otp };
  await sendEmail(
    otpEmail(email, otp),
    config.OTP_PROVIDER,
    "The verification code could not be delivered. Please try again.",
  );
  return {};
}
export async function initiateCheckout(payment: {
  id: string;
  amountKobo: number;
  method: string;
  email: string;
}) {
  if (config.PAYMENT_PROVIDER === "demo") return {};
  if (config.PAYMENT_PROVIDER === "paystack")
    return initializePaystack(payment);
  // Configurable server-to-server bridge. A provider-specific integration must implement this documented contract.
  const response = await fetch(config.PAYMENT_INITIATE_URL!, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.PAYMENT_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": payment.id,
    },
    body: JSON.stringify({
      reference: payment.id,
      amountKobo: payment.amountKobo,
      currency: "NGN",
      method: payment.method,
      email: payment.email,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new ApiError(502, "Payment checkout is temporarily unavailable.");
  const result = (await response.json()) as {
    externalRef?: string;
    checkoutUrl?: string;
  };
  if (!result.externalRef || !result.checkoutUrl?.startsWith("https://"))
    throw new ApiError(502, "Payment provider returned an invalid checkout.");
  return { externalRef: result.externalRef, checkoutUrl: result.checkoutUrl };
}
