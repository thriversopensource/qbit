import nodemailer from 'nodemailer';
import { env } from './env.js';

/** These ports speak TLS from the start. Elsewhere, a password is never sent before STARTTLS. */
const TLS_PORTS = [465, 2465];

export const mailer = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: TLS_PORTS.includes(env.SMTP_PORT),
  requireTLS: env.SMTP_USER !== undefined,
  ...(env.SMTP_USER && env.SMTP_PASSWORD ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
});
