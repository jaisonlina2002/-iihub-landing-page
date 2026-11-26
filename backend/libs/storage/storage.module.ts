import path from 'node:path';

import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ClamdMalwareScanner } from './clamd-scanner';
import { LocalObjectStorage } from './local-object-storage';
import {
  MALWARE_SCANNER,
  SimulatedCleanMalwareScanner,
  UnavailableMalwareScanner,
  malwareScannerMode,
} from './malware-scanner';
import { OBJECT_STORAGE } from './object-storage';

/** Nest injection token for StorageConfig. */
export const STORAGE_CONFIG = 'STORAGE_CONFIG';

export interface StorageConfig {
  /** Holds the clean/ area; quarantine and infected live in ingest/. */
  rootDir: string;
  /** Where multer writes request bodies before they are validated. */
  incomingDir: string;
}

/**
 * Where post documents live under the media root (docs/architecture/media):
 *   documents/post-documents/<ab>/<cd>/<key>   scanned clean
 *   system/ingest/documents/<key>              waiting for the scan
 *   system/infected/<category>/<key>           ClamAV found malware: kept 60 days as evidence
 *                                              (libs/storage/quarantine.ts)
 * system/ is owner-only and never served: the proxy mounts only the images'
 * display/ folders. Keeping ingest/ on the same disk as documents/ makes the
 * move after the scan a rename, and waiting files survive restarts.
 */
export const POST_DOCUMENT_AREA_DIRS = {
  quarantine: 'system/ingest/documents',
  clean: 'documents/post-documents',
  infected: 'system/infected/post-documents',
} as const;

/** Organisation logo files uploaded on the org settings page, same rules. */
export const LOGO_FILE_AREA_DIRS = {
  quarantine: 'system/ingest/logo-files',
  clean: 'documents/org-logo-files',
  infected: 'system/infected/org-logo-files',
} as const;

/** Injection token for the organisation logo files' storage. */
export const LOGO_OBJECT_STORAGE = 'LOGO_OBJECT_STORAGE';

/**
 * POST_ATTACHMENTS_DIR, relative to the service's working directory unless
 * absolute. The default sits inside backend/var, which is
 * git- and docker-ignored and is not a served directory.
 */
export const DEFAULT_POST_ATTACHMENTS_DIR = 'var/post-attachments';

export function storageConfigFrom(config: ConfigService): StorageConfig {
  const rootDir = path.resolve(
    config.get<string>('POST_ATTACHMENTS_DIR') || DEFAULT_POST_ATTACHMENTS_DIR,
  );
  return { rootDir, incomingDir: path.join(rootDir, 'system', 'ingest', 'incoming') };
}

@Module({
  providers: [
    { provide: STORAGE_CONFIG, inject: [ConfigService], useFactory: storageConfigFrom },
    {
      provide: OBJECT_STORAGE,
      inject: [STORAGE_CONFIG],
      useFactory: async ({ rootDir }: StorageConfig) => {
        const storage = new LocalObjectStorage(rootDir, POST_DOCUMENT_AREA_DIRS, ['clean']);
        await storage.ensureLayout();
        return storage;
      },
    },
    {
      provide: LOGO_OBJECT_STORAGE,
      inject: [STORAGE_CONFIG],
      useFactory: async ({ rootDir }: StorageConfig) => {
        const storage = new LocalObjectStorage(rootDir, LOGO_FILE_AREA_DIRS, ['clean']);
        await storage.ensureLayout();
        return storage;
      },
    },
    // In production every upload stays in quarantine until a scanner can clear
    // it. Elsewhere the simulation is bound by default, so the feature is
    // usable; MALWARE_SCANNER=quarantine-all holds the files there instead.
    {
      provide: MALWARE_SCANNER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const mode = malwareScannerMode({
          MALWARE_SCANNER: config.get<string>('MALWARE_SCANNER'),
          APP_ENV: config.get<string>('APP_ENV'),
        });
        if (mode === 'clamd') {
          const port = Number(config.get<string>('CLAMD_PORT') ?? 3310);
          return new ClamdMalwareScanner({
            host: config.get<string>('CLAMD_HOST') || 'clamav',
            port: Number.isInteger(port) && port > 0 ? port : 3310,
            // A socket file, when given, wins over host/port (staging: clamd
            // listens only on /srv/clamd/clamd.sock, mounted as /run/clamd).
            socketPath: config.get<string>('CLAMD_SOCKET') || undefined,
            timeoutMs: Number(config.get<string>('CLAMD_TIMEOUT_MS') ?? 60_000) || 60_000,
          });
        }
        new Logger('StorageModule').warn(
          mode === 'simulated-clean'
            ? 'Malware scanning is SIMULATED: uploads are treated as clean without being scanned. Not a production mode.'
            : 'Malware scanning is UNAVAILABLE: uploads stay in quarantine and are never served.',
        );
        return mode === 'simulated-clean'
          ? new SimulatedCleanMalwareScanner()
          : new UnavailableMalwareScanner();
      },
    },
  ],
  exports: [STORAGE_CONFIG, OBJECT_STORAGE, LOGO_OBJECT_STORAGE, MALWARE_SCANNER],
})
export class StorageModule {}
