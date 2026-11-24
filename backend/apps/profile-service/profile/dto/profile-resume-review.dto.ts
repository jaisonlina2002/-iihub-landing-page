import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';

export const RESUME_REVIEW_FIELDS = [
  'about',
  'location',
  'linkedin',
  'portfolio',
  'skills',
  'languages',
  'certifications',
] as const;

export type ResumeReviewField = (typeof RESUME_REVIEW_FIELDS)[number];

export class ProfileResumeReviewDto {
  @IsIn(['keep', 'discard'])
  action!: 'keep' | 'discard';

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  educationIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  experienceIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsIn(RESUME_REVIEW_FIELDS, { each: true })
  fields?: ResumeReviewField[];
}
