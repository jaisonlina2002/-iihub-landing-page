import { MediaStoreModule } from '../../media-service/media-store/media-store.module';
import { PostImagesController } from './images/post-images.controller';
import { PostImagesService } from './images/post-images.service';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';

import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { diskStorage } from 'multer';

import { AuthModule } from '../../identity-service/auth/auth.module';
import { AlertsModule } from '../../notification-service/alerts/alerts.module';
import { AssociationsModule } from '../../organization-service/associations/associations.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { RelationshipsModule } from '../../relationship-service/relationships/relationships.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { STORAGE_CONFIG, type StorageConfig, StorageModule } from '../../../libs/storage/storage.module';
import { AttachmentCleanupService } from './attachments/attachment-cleanup.service';
import { AttachmentScanService } from './attachments/attachment-scan.service';
import { AttachmentScanWorker } from './attachments/attachment-scan.worker';
import { ATTACHMENT_UPLOAD } from './attachments/attachment-policy';
import { PostAccessService } from './attachments/post-access.service';
import { PostsController } from './drafts/posts.controller';
import { PostsService } from './drafts/posts.service';
import { PostAttachmentsController } from './attachments/post-attachments.controller';
import { PostAttachmentsService } from './attachments/post-attachments.service';
import { DocumentAccessController } from './document-access/document-access.controller';
import { DocumentAccessService } from './document-access/document-access.service';
import { NdaController } from './nda/nda.controller';
import { NdaService } from './nda/nda.service';

/**
 * Post Module. M2-5-PST-03 adds attachments; PST-05 adds drafts and atomic
 * publish (drafts/). PostAttachmentsService is exported so the feed module
 * (M2-5-PST-09) reads published posts' files through the same scan gate.
 */
@Module({
  imports: [
    AuthModule, // RbacService for account ownership
    RateLimitModule, // UploadRateLimitGuard
    StorageModule,
    MediaStoreModule, // MEDIA_CONFIG for post picture links
    NotificationsModule,
    AlertsModule,
    RelationshipsModule,
    AssociationsModule, // Notify my students on an institution publish
    // Uploads stream to disk, not memory (50 MB each). Names are random so
    // the client's file name never reaches the filesystem. One part only.
    MulterModule.registerAsync({
      imports: [StorageModule],
      inject: [STORAGE_CONFIG],
      useFactory: async ({ incomingDir }: StorageConfig) => {
        await mkdir(incomingDir, { recursive: true });
        return {
          storage: diskStorage({
            destination: incomingDir,
            filename: (_request, _file, done) => done(null, randomUUID()),
          }),
          // Browsers send UTF-8 file names; busboy's default (latin1) turns
          // "résumé.pdf" into "rÃ©sumÃ©.pdf".
          defParamCharset: 'utf8',
          limits: {
            fileSize: ATTACHMENT_UPLOAD.MAX_BYTES,
            files: 1,
            fields: 0,
            parts: 1,
          },
        };
      },
    }),
  ],
  controllers: [PostsController, PostAttachmentsController, DocumentAccessController, NdaController, PostImagesController],
  providers: [
    PostsService,
    PostAccessService,
    PostAttachmentsService,
    AttachmentCleanupService,
    AttachmentScanService,
    AttachmentScanWorker,
    DocumentAccessService,
    NdaService,
    PostImagesService,
  ],
  // NdaService is exported so the feed module can gate a post's body and
  // files on the viewer's agreement (objective #5).
  exports: [PostAttachmentsService, NdaService, PostImagesService],
})
export class PostModule {}
