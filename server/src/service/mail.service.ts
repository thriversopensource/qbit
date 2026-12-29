import { env } from '../configs/env.js';
import { mailer } from '../configs/mail.config.js';
import type { MailJob } from '../configs/queue.config.js';

interface Copy {
  subject: string;
  heading: string;
  body: string;
  note: string;
  /** Where the button leads. Emails that only inform have none. */
  action?: { path: string; label: string };
}

const COPY: Record<MailJob['kind'], Copy> = {
  verify: {
    subject: 'Confirm your email for Qbit',
    heading: 'Confirm your email',
    body: 'Confirm this address to host live quizzes on Qbit.',
    action: { path: '/verify-email', label: 'Confirm email' },
    note: 'The link works once, for 24 hours. If you did not create a Qbit account, ignore this email.',
  },
  reset: {
    subject: 'Reset your Qbit password',
    heading: 'Reset your password',
    body: 'Choose a new password for your Qbit host account.',
    action: { path: '/reset-password', label: 'Choose a new password' },
    note: 'The link works once, for 30 minutes. If you did not ask for this, ignore this email and your password stays the same.',
  },
  email: {
    subject: 'Confirm your new email for Qbit',
    heading: 'Confirm your new email',
    body: 'Confirm this address to use it for your Qbit account. Until then, your old one stays in place.',
    action: { path: '/confirm-new-email', label: 'Use this email' },
    note: 'The link works once, for 24 hours. If you did not ask for this, ignore this email.',
  },
  'email-changed': {
    subject: 'Your Qbit email was changed',
    heading: 'Your email was changed',
    body: 'Your Qbit account now uses a different email address, so this one no longer signs in.',
    note: 'If you did not do this, tell the people who run this Qbit site.',
  },
  'password-changed': {
    subject: 'Your Qbit password was changed',
    heading: 'Your password was changed',
    body: 'The password for your Qbit account was just changed, and your other devices were signed out.',
    note: 'If you did not do this, choose "Forgot your password?" on the Qbit sign-in page right away.',
  },
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function renderMail({ kind, to, displayName, token }: MailJob) {
  const { subject, heading, body, note, action } = COPY[kind];
  // After the #, so the token never reaches a server log or a Referer header.
  const link = action && `${env.APP_URL}${action.path}#${token}`;
  return {
    from: env.MAIL_FROM,
    to,
    subject,
    text: [`Hi ${displayName},`, body, link, note].filter(Boolean).join('\n\n'),
    html: `<!doctype html>
<html lang="en"><body style="margin:0;padding:32px 16px;background:#0D1117;font-family:Inter,Segoe UI,Arial,sans-serif;">
<div style="max-width:480px;margin:0 auto;padding:32px;background:#161B22;border:1px solid #30363D;border-radius:16px;color:#C9D1D9;font-size:16px;line-height:1.6;">
<h1 style="margin:0 0 16px;color:#FFFFFF;font-family:'Space Grotesk',Segoe UI,Arial,sans-serif;font-size:24px;line-height:1.3;">${heading}</h1>
<p style="margin:0 0 24px;">Hi ${escapeHtml(displayName)},<br>${body}</p>
${
  action
    ? `<p style="margin:0 0 24px;"><a href="${link}" style="display:inline-block;padding:12px 24px;background:#10B981;border-radius:10px;color:#0D1117;font-weight:700;text-decoration:none;">${action.label}</a></p>
<p style="margin:0 0 16px;color:#8B949E;font-size:14px;">Button not working? Open this link:<br><a href="${link}" style="color:#34D399;word-break:break-all;">${link}</a></p>`
    : ''
}
<p style="margin:0;color:#8B949E;font-size:14px;">${note}</p>
</div></body></html>`,
  };
}

export async function sendMail(job: MailJob): Promise<void> {
  await mailer.sendMail(renderMail(job));
}
