import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { ATTACHMENT_ACCESS, type AttachmentAccess, INBOX_LIMIT_MAX, REQUEST_STATUSES } from './document-access.policy';

/** PATCH /api/posts/:postId/attachments/:attachmentId/access */
export class SetAttachmentAccessDto {
  @IsIn(ATTACHMENT_ACCESS as unknown as string[], { message: `access must be one of: ${ATTACHMENT_ACCESS.join(', ')}` })
  access!: AttachmentAccess;
}

/** GET /api/document-access/requests */
export class AccessInboxQueryDto {
  @IsOptional()
  @IsIn(REQUEST_STATUSES as unknown as string[], { message: `status must be one of: ${REQUEST_STATUSES.join(', ')}` })
  status?: (typeof REQUEST_STATUSES)[number];

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(INBOX_LIMIT_MAX)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

/** GET /api/documents/download?token= */
export class DocumentDownloadQueryDto {
  @IsString()
  @MaxLength(1024)
  token!: string;
}
