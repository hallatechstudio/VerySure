export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};
function frame(
  preheader: string,
  eyebrow: string,
  title: string,
  content: string,
) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head><body style="margin:0;background:#FAF7F1;color:#210C02;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(preheader)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F1"><tr><td align="center" style="padding:40px 16px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr><td style="padding:0 8px 26px"><span style="display:inline-block;background:#C42121;color:white;border-radius:12px;padding:9px 13px;font-size:24px;font-weight:bold">✓</span><span style="font-size:26px;font-weight:bold;letter-spacing:-1px;margin-left:10px">Verysure<span style="color:#C42121">.</span></span><p style="margin:10px 0 0;color:#81756E;font-size:10px;letter-spacing:2px">VERIFY BEFORE YOU BUY</p></td></tr><tr><td style="background:#ffffff;border:1px solid #E8E1D7;border-radius:18px;padding:36px 28px"><p style="font-size:11px;letter-spacing:2px;color:#C42121;font-weight:bold;margin:0 0 18px">${escapeHtml(eyebrow)}</p><h1 style="font-size:30px;line-height:1.2;letter-spacing:-1px;margin:0 0 24px">${escapeHtml(title)}</h1>${content}</td></tr><tr><td align="center" style="padding:26px 18px;color:#81756E;font-size:12px;line-height:1.8">Protecting everyday purchases. Together.<br>Verysure · Secure account communications</td></tr></table></td></tr></table></body></html>`;
}
const paragraph = (text: string) =>
  `<p style="font-size:15px;line-height:1.8;margin:0 0 18px;color:#584B42">${escapeHtml(text)}</p>`;
export function otpEmail(to: string, code: string): EmailMessage {
  return {
    to,
    subject: "Your Verysure verification code",
    text: `Your Verysure verification code is ${code}. It expires in five minutes. If you did not request this code, ignore this email. Never share this code.`,
    html: frame(
      "Your verification code expires in five minutes.",
      "ONE SMALL STEP TO CERTAINTY",
      "Let’s confirm it’s you.",
      paragraph(
        "Use the code below to finish creating your Verysure account.",
      ) +
        `<div style="padding:24px;background:#FAF7F1;border:1px solid #E8E1D7;border-radius:12px;text-align:center;font-size:36px;letter-spacing:8px;font-weight:bold;color:#C42121">${escapeHtml(code)}</div>` +
        `<p style="margin:18px 0 24px;text-align:center;color:#81756E;font-size:13px">Expires in 5 minutes · Use once</p>` +
        paragraph(
          "Keep this code private. Verysure will never ask you to share it with someone else.",
        ) +
        paragraph(
          "If you did not request this email, you can safely ignore it.",
        ),
    ),
  };
}
export function invitationEmail(input: {
  to: string;
  name: string;
  inviter: string;
  role: string;
  url: string;
  expiresAt: Date;
}): EmailMessage {
  const expiry = input.expiresAt.toUTCString();
  const url = new URL(input.url);
  if (!["https:", "http:"].includes(url.protocol))
    throw new Error("Invalid invitation URL");
  const intro = `${input.inviter} has invited you to join Verysure as ${input.role}.`;
  return {
    to: input.to,
    subject: `You’re invited to Verysure · ${input.role}`,
    text: `Hello ${input.name},\n\n${intro}\n\nAccept your invitation and choose your own password:\n${input.url}\n\nInvited email: ${input.to}\nAccess: ${input.role}\nExpires: ${expiry} (48 hours after sending)\n\nThis invitation can be used once. No password is included in this email. If this invitation was unexpected, ignore it or contact the person who invited you.\n\nVerysure — Verify before you buy.`,
    html: frame(
      "Your workspace invitation is ready. Choose your own password to get started.",
      "YOUR WORKSPACE IS WAITING",
      "Good work starts with the right people.",
      paragraph(`Hello ${input.name},`) +
        paragraph(intro) +
        `<table role="presentation" width="100%" style="border:1px solid #E8E1D7;border-radius:12px;background:#FAF7F1;margin:24px 0" cellpadding="16"><tr><td style="font-size:13px;line-height:1.8"><span style="color:#81756E">INVITED EMAIL</span><br><strong>${escapeHtml(input.to)}</strong><br><br><span style="color:#81756E">YOUR ACCESS</span><br><strong>${escapeHtml(input.role)}</strong></td></tr></table>` +
        paragraph(
          "Accept your invitation, confirm your contact details and create a private password. Your workspace will be ready after you sign in.",
        ) +
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0"><tr><td align="center" bgcolor="#C42121" style="border-radius:10px"><a href="${escapeHtml(input.url)}" style="display:inline-block;padding:16px 27px;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;border:1px solid #C42121;border-radius:10px">Accept invitation →</a></td></tr></table>` +
        paragraph(`This single-use invitation expires ${expiry}.`) +
        `<p style="font-size:12px;color:#81756E;line-height:1.8;border-top:1px solid #E8E1D7;padding-top:20px">Button not opening? Copy this link into your browser:<br><a href="${escapeHtml(input.url)}" style="color:#C42121;word-break:break-all">${escapeHtml(input.url)}</a></p>` +
        paragraph(
          "You will choose your own password; no one needs to send it to you. If you were not expecting this invitation, ignore it or contact the person who invited you.",
        ),
    ),
  };
}
