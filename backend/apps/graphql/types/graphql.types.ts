import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

@ObjectType('SearchPersonHit')
export class SearchPersonHitGql {
  @Field(() => ID)
  id!: string;

  @Field()
  fullName!: string;

  @Field()
  username!: string;

  @Field(() => String, { nullable: true })
  avatarUrl!: string | null;

  @Field(() => String, { nullable: true })
  location!: string | null;

  @Field(() => [String])
  personas!: string[];

  @Field(() => Boolean)
  verified!: boolean;

  @Field(() => String, { nullable: true })
  headline?: string | null;
}

@ObjectType('SearchOrgHit')
export class SearchOrgHitGql {
  @Field(() => ID)
  id!: string;

  @Field()
  kind!: string;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  slug!: string | null;

  @Field(() => String, { nullable: true })
  logoUrl!: string | null;

  @Field(() => String, { nullable: true })
  city!: string | null;

  @Field(() => Boolean)
  verified!: boolean;
}

@ObjectType('SearchPostAuthor')
export class SearchPostAuthorGql {
  @Field()
  displayName!: string;

  @Field(() => String, { nullable: true })
  avatarUrl!: string | null;

  @Field(() => String, { nullable: true })
  username!: string | null;
}

@ObjectType('SearchPostHit')
export class SearchPostHitGql {
  @Field(() => ID)
  id!: string;

  @Field()
  postType!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => String, { nullable: true })
  excerpt!: string | null;

  @Field()
  publishedAt!: string;

  @Field(() => SearchPostAuthorGql)
  author!: SearchPostAuthorGql;
}

@ObjectType('SearchSuggestResult')
export class SearchSuggestResultGql {
  @Field(() => [SearchPersonHitGql])
  people!: SearchPersonHitGql[];

  @Field(() => [SearchOrgHitGql])
  orgs!: SearchOrgHitGql[];

  @Field(() => [SearchPostHitGql])
  posts!: SearchPostHitGql[];
}

@ObjectType('SearchPage')
export class SearchPageGql {
  @Field(() => [SearchPersonHitGql])
  people!: SearchPersonHitGql[];

  @Field(() => [SearchOrgHitGql])
  orgs!: SearchOrgHitGql[];

  @Field(() => [SearchPostHitGql])
  posts!: SearchPostHitGql[];

  @Field(() => String, { nullable: true })
  nextCursor!: string | null;
}

@ObjectType('PostAuthor')
export class PostAuthorGql {
  @Field()
  displayName!: string;

  @Field(() => String, { nullable: true })
  avatarUrl!: string | null;

  @Field(() => String, { nullable: true })
  username!: string | null;

  @Field(() => String, { nullable: true })
  logoUrl!: string | null;

  @Field(() => Boolean)
  verified!: boolean;
}

@ObjectType('PostStats')
export class PostStatsGql {
  @Field(() => Int)
  likes!: number;

  @Field(() => Int)
  comments!: number;

  @Field(() => Int)
  reshares!: number;

  @Field(() => Boolean)
  liked!: boolean;

  @Field(() => Boolean)
  reshared!: boolean;
}

@ObjectType('PostAttachment')
export class PostAttachmentGql {
  @Field(() => ID)
  id!: string;

  @Field(() => ID)
  postId!: string;

  @Field()
  fileName!: string;

  @Field()
  contentType!: string;

  @Field(() => Int)
  sizeBytes!: number;

  @Field()
  uploadedAt!: string;

  @Field()
  scanStatus!: string;

  @Field()
  access!: string;
}

@ObjectType('PostImageUrl')
export class PostImageUrlGql {
  @Field()
  width!: string;

  @Field()
  url!: string;
}

@ObjectType('PostImage')
export class PostImageGql {
  @Field(() => ID)
  assetId!: string;

  @Field(() => Int)
  position!: number;

  @Field(() => String, { nullable: true })
  caption!: string | null;

  @Field(() => String, { nullable: true })
  altText!: string | null;

  @Field(() => Int, { nullable: true })
  width!: number | null;

  @Field(() => Int, { nullable: true })
  height!: number | null;

  @Field()
  url!: string;

  @Field(() => [PostImageUrlGql])
  urls!: PostImageUrlGql[];
}

@ObjectType('PostRelationship')
export class PostRelationshipGql {
  @Field()
  state!: string;
}

@ObjectType('PostDetail')
export class PostDetailGql {
  @Field(() => ID)
  id!: string;

  @Field()
  postType!: string;

  @Field()
  accountType!: string;

  @Field()
  audience!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => String, { nullable: true })
  body!: string | null;

  @Field(() => [String], { nullable: true })
  tags!: string[] | null;

  @Field()
  publishedAt!: string;

  @Field(() => PostAuthorGql)
  author!: PostAuthorGql;

  /** JSON-serialised public details (PROTECTED_DETAIL_KEYS stripped when NDA-locked). */
  @Field()
  detailsJson!: string;

  @Field(() => PostStatsGql)
  stats!: PostStatsGql;

  @Field(() => Boolean)
  mine!: boolean;

  @Field(() => Boolean)
  applied!: boolean;

  @Field(() => Boolean)
  gated!: boolean;

  @Field()
  ndaState!: string;

  @Field(() => PostRelationshipGql)
  viewerRelationship!: PostRelationshipGql;

  @Field(() => [PostAttachmentGql])
  attachments!: PostAttachmentGql[];

  @Field(() => [PostImageGql])
  images!: PostImageGql[];
}

@ObjectType('ProfileEducation')
export class ProfileEducationGql {
  @Field()
  institution!: string;

  @Field(() => String, { nullable: true })
  level!: string | null;

  @Field(() => String, { nullable: true })
  degree!: string | null;

  @Field(() => Int, { nullable: true })
  startYear!: number | null;

  @Field(() => Int, { nullable: true })
  endYear!: number | null;

  @Field(() => Boolean)
  verified!: boolean;
}

@ObjectType('ProfileExperience')
export class ProfileExperienceGql {
  @Field()
  organisation!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => Int, { nullable: true })
  startYear!: number | null;

  @Field(() => Int, { nullable: true })
  endYear!: number | null;

  @Field(() => Boolean)
  verified!: boolean;
}

@ObjectType('PersonProfile')
export class PersonProfileGql {
  @Field(() => ID)
  id!: string;

  @Field()
  fullName!: string;

  @Field()
  username!: string;

  @Field(() => String, { nullable: true })
  avatarUrl!: string | null;

  @Field(() => String, { nullable: true })
  headline!: string | null;

  @Field()
  view!: string;

  @Field(() => PostRelationshipGql)
  relationship!: PostRelationshipGql;

  @Field(() => Int, { nullable: true })
  mutualCount!: number | null;

  @Field(() => String, { nullable: true })
  coverUrl?: string | null;

  @Field(() => String, { nullable: true })
  location?: string | null;

  @Field(() => String, { nullable: true })
  bio?: string | null;

  @Field(() => [String])
  personas!: string[];

  @Field(() => Boolean)
  verified!: boolean;

  @Field(() => [String])
  skills!: string[];

  @Field(() => [ProfileEducationGql])
  education!: ProfileEducationGql[];

  @Field(() => [ProfileExperienceGql])
  experience!: ProfileExperienceGql[];
}
