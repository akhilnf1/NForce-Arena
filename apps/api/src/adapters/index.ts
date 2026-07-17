import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { createEmailProvider, type EmailProvider } from './email/index.js';
import { createStorageProvider, type StorageProvider } from './storage/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    email: EmailProvider;
    storage: StorageProvider;
  }
}

/** Registers the environment-selected email + storage adapters on the instance. */
export default fp(async function adaptersPlugin(app: FastifyInstance) {
  app.decorate('email', createEmailProvider(app.log));
  app.decorate('storage', createStorageProvider());
});

export type { EmailProvider, EmailMessage } from './email/index.js';
export type { StorageProvider } from './storage/index.js';
