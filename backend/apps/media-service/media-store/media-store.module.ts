import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MulterModule } from '@nestjs/platform-express';
import { diskStorage } from 'multer';

import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { StorageModule } from '../../../libs/storage/storage.module';
import { IMAGE_RULES } from './image-processing';
import { IMAGE_PROCESSOR, type ImageProcessor, LocalImageProcessor, RemoteImageProcessor } from './image-processor';
import { encryptionFrom, KEY_PROVIDER, type KeyProvider, keyProviderFromEnv, UnavailableKeyProvider } from './key-provider';
import { MEDIA_CONFIG, MEDIA_STORE, type MediaConfig, MediaAssetsService } from './media-assets.service';
import { MediaPublicController } from './media-public.controller';
import { MediaController } from './media.controller';
import { LocalMediaBackend, MediaStore } from './media-store';
import { MediaWorkerService } from './media-worker.service';
import { MEDIA_URL_SIGNER, MediaUrlSigner, mediaUrlSecretFrom } from './media-url-signer';
import { SignMediaUrlsInterceptor } from './sign-media-urls.interceptor';

/** MEDIA_ROOT, relative to the service's working directory unless absolute. */
export const DEFAULT_MEDIA_ROOT = 'var/media';

export function mediaRootFrom(config: ConfigService): string {
  return path.resolve(config.get<string>('MEDIA_ROOT') || DEFAULT_MEDIA_ROOT);
}

export function mediaConfigFrom(config: ConfigService): MediaConfig {
  const port = config.get<string>('PORT') || '4000';
  const base = (config.get<string>('MEDIA_PUBLIC_BASE_URL') || `http://localhost:${port}/media`).replace(/\/+$/, '');
  return { publicBaseUrl: base, incomingDir: path.join(mediaRootFrom(config), 'system', 'ingest', 'incoming') };
}

function refuseRatio(config: ConfigService): number {
  const value = Number(config.get<string>('MEDIA_REFUSE_UPLOADS_AT') ?? 0.9);
  return value > 0 && value <= 1 ? value : 0.9;
}

/**
 * MEDIA_PROCESSOR_URL set: images are decoded in the isolated media-processor
 * container (staging, production). Unset: in-process, for development.
 */
export function imageProcessorFrom(config: ConfigService): ImageProcessor {
  const url = (config.get<string>('MEDIA_PROCESSOR_URL') ?? '').trim();
  const token = (config.get<string>('MEDIA_PROCESSOR_TOKEN') ?? '').trim();
  const appEnv = (config.get<string>('APP_ENV') ?? '').trim().toLowerCase();
  if (url && token) return new RemoteImageProcessor(url, token);
  if (appEnv === 'staging' || appEnv === 'production') {
    new Logger('MediaStoreModule').warn(
      'Images are decoded INSIDE the API process (MEDIA_PROCESSOR_URL/TOKEN not set). Use the media-processor container.',
    );
  }
  return new LocalImageProcessor();
}

@Module({
  imports: [
    StorageModule, // MALWARE_SCANNER
    RateLimitModule, // UploadRateLimitGuard
    // Raw images stream to disk (ingest/incoming, owner-only), never to memory.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const { incomingDir } = mediaConfigFrom(config);
        await mkdir(incomingDir, { recursive: true, mode: 0o700 });
        return {
          storage: diskStorage({
            destination: incomingDir,
            filename: (_request, _file, done) => done(null, randomUUID()),
          }),
          limits: { fileSize: IMAGE_RULES.MAX_BYTES, files: 1, fields: 3, parts: 4, fieldSize: 1024 },
        };
      },
    }),
  ],
  controllers: [MediaController, MediaPublicController],
  providers: [
    { provide: MEDIA_CONFIG, inject: [ConfigService], useFactory: mediaConfigFrom },
    {
      provide: KEY_PROVIDER,
      // No key at all when encryption is off (staging): nothing to configure.
      useFactory: (): KeyProvider =>
        encryptionFrom(process.env)
          ? keyProviderFromEnv(process.env)
          : new UnavailableKeyProvider('media encryption is off'),
    },
    {
      provide: MEDIA_STORE,
      inject: [ConfigService, KEY_PROVIDER],
      useFactory: async (config: ConfigService, keys: KeyProvider) => {
        const backend = new LocalMediaBackend(mediaRootFrom(config));
        await backend.ensureLayout();
        return new MediaStore(backend, keys, {
          refuseUploadsAtRatio: refuseRatio(config),
          encrypt: encryptionFrom(process.env),
        });
      },
    },
    {
      provide: IMAGE_PROCESSOR,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ImageProcessor => imageProcessorFrom(config),
    },
    {
      provide: MEDIA_URL_SIGNER,
      inject: [MEDIA_CONFIG],
      useFactory: (config: MediaConfig) => new MediaUrlSigner(config.publicBaseUrl, mediaUrlSecretFrom(process.env)),
    },
    // Every JSON response: our image links get an expiring signature.
    { provide: APP_INTERCEPTOR, useClass: SignMediaUrlsInterceptor },
    MediaAssetsService,
    MediaWorkerService,
  ],
  exports: [MEDIA_STORE, MEDIA_CONFIG, MediaAssetsService, KEY_PROVIDER, MEDIA_URL_SIGNER],
})
export class MediaStoreModule {}
