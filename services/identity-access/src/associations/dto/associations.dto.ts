import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

import {
  ASSOCIATION_STATUSES,
  ASSOCIATIONS_MAX,
  RELATIONSHIP_TYPES,
  type AssociationStatus,
  type RelationshipType,
} from '../associations.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toInt = ({ value }: { value: unknown }) => (typeof value === 'string' ? Number.parseInt(value, 10) : value);

/** Keyset paging for every association list. */
export class AssociationPageQueryDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(128)
  cursor?: string;

  @Transform(toInt)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(ASSOCIATIONS_MAX)
  limit?: number;
}

/** GET /api/institution/associations?status=&type= - the directory. */
export class DirectoryQueryDto extends AssociationPageQueryDto {
  @IsOptional()
  @IsIn(ASSOCIATION_STATUSES)
  status?: AssociationStatus;

  @IsOptional()
  @IsIn(RELATIONSHIP_TYPES)
  type?: RelationshipType;
}

/** POST /api/associations - a person asks an institution to confirm them. */
export class RequestAssociationDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  institution!: string;

  @IsIn(RELATIONSHIP_TYPES)
  relationshipType!: RelationshipType;
}

/** POST /api/institution/associations/invite. */
export class InviteAssociationDto {
  @IsUUID()
  userId!: string;

  @IsIn(RELATIONSHIP_TYPES)
  relationshipType!: RelationshipType;
}

/** PATCH /api/institution/associations/:id. */
export class ChangeTypeDto {
  @IsIn(RELATIONSHIP_TYPES)
  relationshipType!: RelationshipType;
}
