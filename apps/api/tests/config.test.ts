import { describe, it, expect, beforeEach, vi } from 'vitest';
import { loadConfig } from '../src/lib/config.js';

// Each test gets a fresh module registry so the config cache does not leak.
describe('loadConfig', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('rejects a too-short JWT secret', async () => {
    const { loadConfig: fresh } = await import('../src/lib/config.js');
    const prev = process.env.JWT_SECRET;
    process.env.DATABASE_URL = 'postgresql://x';
    process.env.JWT_SECRET = 'short';
    expect(() => fresh()).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = prev;
  });

  it('applies defaults for optional vars', () => {
    process.env.DATABASE_URL = 'postgresql://x';
    process.env.JWT_SECRET = 'a-sufficiently-long-secret-value';
    const config = loadConfig();
    expect(config.API_PORT).toBe(4000);
    expect(config.EMAIL_PROVIDER).toBe('console');
  });
});
