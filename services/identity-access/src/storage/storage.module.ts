import path from 'node:path';

import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { LocalObjectStorage } from './local-object-storage';
import { MALWARE_SCANNER, SimulatedCleanMalwareScanner } from './malware-scanner';
import { OBJECT_STORAGE } from './object-storage';

/** Nest injection token for StorageConfig. */
export const STORAGE_CONFIG = 'STORAGE_CONFIG';

export interface StorageConfig {
  /** Holds the quarantine/, clean/ and infected/ areas. */
  rootDir: string;
  /** Where multer writes request bodies before they are validated. */
  incomingDir: string;
}

/**
 * POST_ATTACHMENTS_DIR, relative to the service's working directory unless
 * absolute. The default sits inside services/identity-access/var, which is
 * git- and docker-ignored and is not a served directory.
 */
export const DEFAULT_POST_ATTACHMENTS_DIR = 'var/post-attachments';

export function storageConfigFrom(config: ConfigService): StorageConfig {
  const rootDir = path.resolve(
    config.get<string>('POST_ATTACHMENTS_DIR') || DEFAULT_POST_ATTACHMENTS_DIR,
  );
  return { rootDir, incomingDir: path.join(rootDir, 'incoming') };
}

@Module({
  providers: [
    { provide: STORAGE_CONFIG, inject: [ConfigService], useFactory: storageConfigFrom },
    {
      provide: OBJECT_STORAGE,
      inject: [STORAGE_CONFIG],
      useFactory: async ({ rootDir }: StorageConfig) => {
        const storage = new LocalObjectStorage(rootDir);
        await storage.ensureLayout();
        return storage;
      },
    },
    // Local-testing simulation: uploads pass the scan immediately (see
    // malware-scanner.ts) so attachments display in the feed for every user.
    { provide: MALWARE_SCANNER, useClass: SimulatedCleanMalwareScanner },
  ],
  exports: [STORAGE_CONFIG, OBJECT_STORAGE, MALWARE_SCANNER],
})
export class StorageModule {}
