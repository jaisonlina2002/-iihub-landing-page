/**
 * Shared GraphQL read-only pilot types for frontend/web and frontend/mobile (Expo).
 * Mirrors backend/apps/graphql/types/graphql.types.ts.
 */

export interface GraphqlSearchPersonHit {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  location: string | null;
  personas: string[];
  verified: boolean;
  headline?: string | null;
}

export interface GraphqlSearchOrgHit {
  id: string;
  kind: string;
  name: string;
  slug: string | null;
  logoUrl: string | null;
  city: string | null;
  verified: boolean;
}

export interface GraphqlSearchPostHit {
  id: string;
  postType: string;
  title: string | null;
  excerpt: string | null;
  publishedAt: string;
  author: {
    displayName: string;
    avatarUrl: string | null;
    username: string | null;
  };
}

export interface GraphqlSearchSuggestResult {
  people: GraphqlSearchPersonHit[];
  orgs: GraphqlSearchOrgHit[];
  posts: GraphqlSearchPostHit[];
}

export interface GraphqlSearchPage {
  people: GraphqlSearchPersonHit[];
  orgs: GraphqlSearchOrgHit[];
  posts: GraphqlSearchPostHit[];
  nextCursor: string | null;
}

export interface GraphqlPostDetail {
  id: string;
  postType: string;
  accountType: string;
  audience: string;
  title: string | null;
  body: string | null;
  tags: string[] | null;
  publishedAt: string;
  author: {
    displayName: string;
    avatarUrl: string | null;
    username: string | null;
    logoUrl: string | null;
    verified: boolean;
  };
  detailsJson: string;
  stats: {
    likes: number;
    comments: number;
    reshares: number;
    liked: boolean;
    reshared: boolean;
  };
  mine: boolean;
  applied: boolean;
  gated: boolean;
  ndaState: string;
  viewerRelationship: {
    state: string;
  };
  attachments: Array<{
    id: string;
    postId: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    uploadedAt: string;
    scanStatus: string;
    access: 'open' | 'on_request' | string;
  }>;
  images: Array<{
    assetId: string;
    position: number;
    caption: string | null;
    altText: string | null;
    width: number | null;
    height: number | null;
    url: string;
    urls: Array<{ width: string; url: string }>;
  }>;
}

export interface PostDetailPilotVariables {
  id: string;
}

export const POST_DETAIL_PILOT_QUERY = `query PostDetailPilot($id: ID!) {
  post(id: $id) {
    id
    postType
    accountType
    audience
    title
    body
    tags
    publishedAt
    author {
      displayName
      avatarUrl
      username
      logoUrl
      verified
    }
    detailsJson
    stats {
      likes
      comments
      reshares
      liked
      reshared
    }
    mine
    applied
    gated
    ndaState
    viewerRelationship {
      state
    }
    attachments {
      id
      postId
      fileName
      contentType
      sizeBytes
      uploadedAt
      scanStatus
      access
    }
    images {
      assetId
      position
      caption
      altText
      width
      height
      url
      urls {
        width
        url
      }
    }
  }
}`;

export interface GraphqlPersonProfile {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  headline: string | null;
  view: string;
  relationship: { state: string };
  mutualCount: number | null;
  coverUrl?: string | null;
  location?: string | null;
  bio?: string | null;
  personas: string[];
  verified: boolean;
  skills: string[];
}
