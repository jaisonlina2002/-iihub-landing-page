import { createHash } from 'node:crypto';

export const PERSISTED_QUERIES = {
  PostDetailPilot: `query PostDetailPilot($id: ID!) {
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
}`,
  SuggestSearch: `query SuggestSearch($q: String!) {
  suggest(q: $q) {
    people { id fullName username avatarUrl location personas verified headline }
    orgs { id kind name slug logoUrl city verified }
    posts { id postType title excerpt publishedAt author { displayName avatarUrl username } }
  }
}`,
  SearchCatalog: `query SearchCatalog($q: String!, $kind: String!, $cursor: String, $limit: Int, $school: String, $org: String, $city: String) {
  search(q: $q, kind: $kind, cursor: $cursor, limit: $limit, school: $school, org: $org, city: $city) {
    people { id fullName username avatarUrl location personas verified headline }
    orgs { id kind name slug logoUrl city verified }
    posts { id postType title excerpt publishedAt author { displayName avatarUrl username } }
    nextCursor
  }
}`,
  MeProfile: `query MeProfile {
  me { id fullName username avatarUrl headline view relationship { state } mutualCount coverUrl location bio personas verified skills }
}`,
  PersonProfile: `query PersonProfile($username: String!) {
  person(username: $username) { id fullName username avatarUrl headline view relationship { state } mutualCount coverUrl location bio personas verified skills }
}`,
} as const;

export function sha256Query(query: string): string {
  return createHash('sha256').update(query.trim()).digest('hex');
}

export const PERSISTED_QUERY_BY_HASH: ReadonlyMap<string, string> = new Map(
  Object.values(PERSISTED_QUERIES).map((q) => [sha256Query(q), q.trim()]),
);
