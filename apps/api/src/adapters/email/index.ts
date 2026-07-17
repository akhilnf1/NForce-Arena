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
 * Placeholder for the Resend (MVP) provider. Wired fully in Phase 10.
 * Kept as a stub so the adapter contract is exercised from Phase 1 onward.
 */
class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly log: FastifyBaseLogger,
  ) {}
  async send(message: EmailMessage): Promise<void> {
    // TODO(phase-10): call Resend HTTP API with this.apiKey / this.from.
    this.log.warn({ to: message.to }, '[email:resend] not yet implemented; message dropped');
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
