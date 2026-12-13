import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

const smtpHost = String(process.env.SMTP_HOST || "").trim();
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpUser = String(process.env.SMTP_USER || "").trim();
const smtpPassword = String(process.env.SMTP_PASSWORD || "");
const smtpSecure =
  String(process.env.SMTP_SECURE || "").toLowerCase() === "true" ||
  smtpPort === 465;
const from = String(
  process.env.SMTP_FROM || process.env.SMTP_USER || "no-reply@shemabible.com",
).trim();
const appUrl = String(
  process.env.PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:5173",
).replace(/\/$/, "");
const testMailMode = String(process.env.SHEMA_TEST_MAIL_MODE || "").toLowerCase() === "capture";

const transporter = smtpHost
  ? nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: smtpUser ? { user: smtpUser, pass: smtpPassword } : undefined,
    })
  : null;

export function mailConfigured() {
  return Boolean(transporter) && !testMailMode;
}
export function publicAppUrl() {
  return appUrl;
}

export async function sendEmail({ to, subject, text, html }) {
  if (testMailMode) return { sent: false, configured: false, test_mode: true };
  if (!transporter) return { sent: false, configured: false };
  await transporter.sendMail({ from, to, subject, text, html });
  return { sent: true, configured: true };
}

export async function sendAdminInvitation({ email, name, role, token }) {
  const link = `${appUrl}/accept-admin-invitation?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: email,
    subject: "You have been invited to Shema administration",
    text: `Hello ${name || "there"},\n\nYou have been invited to Shema as ${role}. Complete your account setup here: ${link}\n\nThis invitation expires in seven days and can only be used once.`,
    html: `<p>Hello ${name || "there"},</p><p>You have been invited to Shema as <strong>${role}</strong>.</p><p><a href="${link}">Complete your account setup</a></p><p>This invitation expires in seven days and can only be used once.</p>`,
  });
}

export async function sendPasswordReset({ email, token }) {
  const link = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: email,
    subject: "Reset your Shema password",
    text: `Use this secure link to reset your Shema password: ${link}\n\nThe link expires in 30 minutes and can only be used once.`,
    html: `<p>Use this secure link to reset your Shema password:</p><p><a href="${link}">Reset password</a></p><p>The link expires in 30 minutes and can only be used once.</p>`,
  });
}

export async function sendEmailVerification({ email, name, token }) {
  const link = `${appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: email,
    subject: "Verify your Shema church administrator account",
    text: `Hello ${name || "there"},\n\nVerify your Shema church administrator account here: ${link}\n\nThis link expires in 24 hours and can only be used once.`,
    html: `<p>Hello ${name || "there"},</p><p>Verify your Shema church administrator account:</p><p><a href="${link}">Verify my email</a></p><p>This link expires in 24 hours and can only be used once.</p>`,
  });
}

export async function sendEmailOtp({ email, name, code }) {
  return sendEmail({
    to: email,
    subject: "Your Shema verification code",
    text: `Hello ${name || "there"},\n\nYour Shema verification code is ${code}. It expires in 10 minutes.\n\nIf you did not create this account, you can ignore this email.`,
    html: `<p>Hello ${name || "there"},</p><p>Your Shema verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes.</p><p>If you did not create this account, you can ignore this email.</p>`,
  });
}
