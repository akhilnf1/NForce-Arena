import type { FastifyBaseLogger } from 'fastify';
import { loadConfig } from '../../lib/config.js';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Dev/test provider: logs the email instead of sending. Keeps local flows
 * (verification, password reset) working without an external account.
 */
class ConsoleEmailProvider implements EmailProvider {
  constructor(private readonly log: FastifyBaseLogger) {}
  async send(message: EmailMessage): Promise<void> {
    this.log.info({ email: { to: message.to, subject: message.subject } }, '[email:console] send');
  }
}

/**
 * Production provider: sends via the Resend HTTP API (no SDK needed — Node 20
 * global `fetch`). Selected with EMAIL_PROVIDER=resend + RESEND_API_KEY.
 */
class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly log: FastifyBaseLogger,
  ) {}
  async send(message: EmailMessage): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        ...(message.text ? { text: message.text } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      this.log.error(
        { to: message.to, status: res.status, detail },
        '[email:resend] send failed',
      );
      throw new Error(`Resend API error ${res.status}: ${detail}`);
    }
    this.log.info({ to: message.to, subject: message.subject }, '[email:resend] sent');
  }
}

/** Factory: chooses the provider from EMAIL_PROVIDER env var (adapter pattern). */
export function createEmailProvider(log: FastifyBaseLogger): EmailProvider {
  const config = loadConfig();
  switch (config.EMAIL_PROVIDER) {
    case 'resend':
      return new ResendEmailProvider(config.RESEND_API_KEY ?? '', config.EMAIL_FROM, log);
    case 'azure-acs':
      // TODO(migration): Azure Communication Services provider.
      return new ConsoleEmailProvider(log);
    case 'console':
    default:
      return new ConsoleEmailProvider(log);
  }
}
