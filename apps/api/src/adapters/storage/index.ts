import { loadConfig } from '../../lib/config.js';

export interface StorageProvider {
  /** Persist bytes and return a retrievable key/URL. */
  put(key: string, body: Buffer, contentType: string): Promise<string>;
  /** Produce a (optionally time-limited) URL for a stored object. */
  getUrl(key: string): Promise<string>;
}

/** No-op provider used when STORAGE_PROVIDER=none (uploads are optional in MVP). */
class NoopStorageProvider implements StorageProvider {
  async put(): Promise<string> {
    throw new Error('Storage is disabled (STORAGE_PROVIDER=none)');
  }
  async getUrl(key: string): Promise<string> {
    return key;
  }
}

/**
 * Placeholder R2/B2 (S3-compatible) provider. Fully wired when uploads land.
 */
class R2StorageProvider implements StorageProvider {
  constructor(private readonly bucket: string) {}
  async put(key: string): Promise<string> {
    // TODO: S3-compatible PutObject to R2/B2.
    return `${this.bucket}/${key}`;
  }
  async getUrl(key: string): Promise<string> {
    return `${this.bucket}/${key}`;
  }
}

/** Factory: chooses the provider from STORAGE_PROVIDER env var (adapter pattern). */
export function createStorageProvider(): StorageProvider {
  const config = loadConfig();
  switch (config.STORAGE_PROVIDER) {
    case 'r2':
    case 'b2':
      return new R2StorageProvider(config.STORAGE_BUCKET);
    case 'azure-blob':
      // TODO(migration): Azure Blob provider.
      return new NoopStorageProvider();
    case 'none':
    default:
      return new NoopStorageProvider();
  }
}
