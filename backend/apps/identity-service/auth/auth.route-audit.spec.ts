import { PostImagesController } from '../../post-service/post/images/post-images.controller';
import { MediaPublicController } from '../../media-service/media-store/media-public.controller';
import { MediaController } from '../../media-service/media-store/media.controller';
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from '@jest/globals';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { AccountController } from '../account/account.controller';
import { AccountEmailsController } from '../account/account-emails.controller';
import { InstitutionAcademicController } from '../../organization-service/academic/institution-academic.controller';
import { OrgLogoController } from '../../organization-service/logo/org-logo.controller';
import { ApplicationsController } from '../../post-service/applications/applications.controller';
import { NotificationsController } from '../../notification-service/notifications/notifications.controller';
import { AppController } from '../../platform/app.controller';
import { HealthController } from '../../platform/health/health.controller';
import { OrganisationProfileController } from '../../organization-service/organisation/organisation-profile.controller';
import { OrgDashboardController } from '../../organization-service/organisation/org-dashboard.controller';
import { OrgPostInsightsController } from '../../organization-service/organisation/org-post-insights.controller';
import { AffiliationsController } from '../../organization-service/affiliations/affiliations.controller';
import { OrgPeopleController } from '../../organization-service/affiliations/org-people.controller';
import { AssociationsController } from '../../organization-service/associations/associations.controller';
import { InstitutionAssociationsController } from '../../organization-service/associations/institution-associations.controller';
import { OrgVerificationController } from '../../organization-service/organisation/org-verification.controller';
import { PagesController } from '../../organization-service/organisation/pages.controller';
import { FeedController } from '../../feed-service/posts/feed.controller';
import { ProfileStatsController } from '../../feed-service/posts/profile-stats.controller';
import { PostAttachmentsController } from '../../post-service/post/attachments/post-attachments.controller';
import { DocumentAccessController } from '../../post-service/post/document-access/document-access.controller';
import { NdaController } from '../../post-service/post/nda/nda.controller';
import { PostsController as DraftPostsController } from '../../post-service/post/drafts/posts.controller';
import { PlatformController } from '../../admin-service/platform-admin/platform.controller';
import { PostsController as CatalogPostsController } from '../../feed-service/posts/posts.controller';
import { ProfileController } from '../../profile-service/profile/profile.controller';
import { AlertsController } from '../../notification-service/alerts/alerts.controller';
import { PeopleController, PeopleSearchController } from '../../profile-service/people/people.controller';
import { OrgFollowController } from '../../relationship-service/relationships/org-follow.controller';
import { RelationshipsController } from '../../relationship-service/relationships/relationships.controller';
import { MessagingController } from '../../messaging-service/messaging/messaging.controller';
import { AuthController } from './auth.controller';
import { GoogleAuthController } from './google/google-auth.controller';
import { OrgAuthController } from './org-auth.controller';
import {
  INSTITUTION_ADMIN_KEY,
  ORG_ADMIN_KEY,
  PLATFORM_ADMIN_KEY,
  REQUIRE_ACCOUNT_TYPES_KEY,
} from './rbac/rbac.decorators';
import { IS_PUBLIC_KEY } from './session/session.decorators';
import { SessionActivityController } from './session/session-activity.controller';

// The backend source: every service (apps/) and shared library (libs/).
const SOURCE_DIRS = ['apps', 'libs'].map((dir) => path.resolve(process.cwd(), dir));

interface RouteInfo {
  method: string;
  path: string;
  protection: string;
  isPublic: boolean;
}

/** Handler first, class second - the same precedence Reflector uses. */
function meta<T>(
  key: string,
  handler: Function,
  klass: Function,
): T | undefined {
  const onHandler = Reflect.getMetadata(key, handler) as T | undefined;
  if (onHandler !== undefined) return onHandler;
  return Reflect.getMetadata(key, klass) as T | undefined;
}

function classify(
  handler: Function,
  klass: Function,
): Pick<RouteInfo, 'protection' | 'isPublic'> {
  const isPublic = meta<boolean>(IS_PUBLIC_KEY, handler, klass) ?? false;
  if (meta<boolean>(PLATFORM_ADMIN_KEY, handler, klass)) {
    return { protection: 'platform-admin', isPublic };
  }
  if (meta<boolean>(INSTITUTION_ADMIN_KEY, handler, klass)) {
    return { protection: 'institution-admin', isPublic };
  }
  if (meta<boolean>(ORG_ADMIN_KEY, handler, klass)) {
    return { protection: 'org-admin', isPublic };
  }
  const types = meta<string[]>(REQUIRE_ACCOUNT_TYPES_KEY, handler, klass) ?? [];
  if (types.length > 0) {
    return {
      protection: `account-types:${[...types].sort().join('+')}`,
      isPublic,
    };
  }
  return { protection: isPublic ? 'public' : 'session', isPublic };
}

function routesOf(controller: Function, prefix: string): RouteInfo[] {
  const routes: RouteInfo[] = [];
  const proto = controller.prototype as Record<string, unknown>;
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (name === 'constructor') continue;
    const handler = proto[name];
    if (typeof handler !== 'function') continue;
    const methodPath = Reflect.getMetadata(PATH_METADATA, handler) as string | string[] | undefined;
    const verbIndex = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
    if (methodPath === undefined || verbIndex === undefined) continue;
    const verb = RequestMethod[verbIndex] as string;
    const paths = Array.isArray(methodPath) ? methodPath : [methodPath];
    for (const p of paths) {
      const full = `/${[prefix, String(p)].filter(Boolean).join('/')}`.replace(/\/+/g, '/');
      routes.push({ method: verb, path: full, ...classify(handler, controller) });
    }
  }
  return routes;
}

function listControllerFiles(dir: string): string[] {
  const names = fs.readdirSync(dir, { recursive: true }) as string[];
  return names
    .filter((entry) => entry.endsWith('.controller.ts'))
    .map((entry) => path.basename(entry))
    .sort();
}

const AUDITED_CONTROLLERS: { file: string; controller: Function }[] = [
  { file: 'app.controller.ts', controller: AppController },
  { file: 'health.controller.ts', controller: HealthController },
  { file: 'institution-academic.controller.ts', controller: InstitutionAcademicController },
  { file: 'org-logo.controller.ts', controller: OrgLogoController },
  { file: 'media.controller.ts', controller: MediaController },
  { file: 'media-public.controller.ts', controller: MediaPublicController },
  { file: 'post-images.controller.ts', controller: PostImagesController },
  { file: 'applications.controller.ts', controller: ApplicationsController },
  { file: 'auth.controller.ts', controller: AuthController },
  { file: 'notifications.controller.ts', controller: NotificationsController },
  { file: 'google-auth.controller.ts', controller: GoogleAuthController },
  { file: 'org-auth.controller.ts', controller: OrgAuthController },
  { file: 'profile.controller.ts', controller: ProfileController },
  {
    file: 'organisation-profile.controller.ts',
    controller: OrganisationProfileController,
  },
  { file: 'org-dashboard.controller.ts', controller: OrgDashboardController },
  { file: 'org-post-insights.controller.ts', controller: OrgPostInsightsController },
  { file: 'affiliations.controller.ts', controller: AffiliationsController },
  { file: 'org-people.controller.ts', controller: OrgPeopleController },
  { file: 'associations.controller.ts', controller: AssociationsController },
  { file: 'institution-associations.controller.ts', controller: InstitutionAssociationsController },
  {
    file: 'org-verification.controller.ts',
    controller: OrgVerificationController,
  },
  { file: 'platform.controller.ts', controller: PlatformController },
  { file: 'pages.controller.ts', controller: PagesController },
  { file: 'account.controller.ts', controller: AccountController },
  { file: 'account-emails.controller.ts', controller: AccountEmailsController },
  // M2-6-16A: the browser tells the server the person did something.
  { file: 'session-activity.controller.ts', controller: SessionActivityController },
  { file: 'relationships.controller.ts', controller: RelationshipsController },
  { file: 'messaging.controller.ts', controller: MessagingController },
  { file: 'people.controller.ts', controller: PeopleController },
  { file: 'people.controller.ts', controller: PeopleSearchController },
  { file: 'org-follow.controller.ts', controller: OrgFollowController },
  { file: 'alerts.controller.ts', controller: AlertsController },
  // Two controllers share this basename on disk (src/post/drafts and
  // src/posts), so both are audited under the same file name.
  { file: 'posts.controller.ts', controller: DraftPostsController },
  {
    file: 'post-attachments.controller.ts',
    controller: PostAttachmentsController,
  },
  { file: 'posts.controller.ts', controller: CatalogPostsController },
  { file: 'feed.controller.ts', controller: FeedController },
  { file: 'profile-stats.controller.ts', controller: ProfileStatsController },
  { file: 'document-access.controller.ts', controller: DocumentAccessController },
  { file: 'nda.controller.ts', controller: NdaController },
];

/**
 * M2-4-02, DO.5 - the route inventory. Every route must appear here with an
 * explicit protection mode, so a controller added (or a route reclassified)
 * without deciding how it is protected fails this test and thus CI.
 */
const EXPECTED_ROUTES: Record<string, string> = {
  'GET /': 'public',
  'GET /health': 'public',
  'GET /api/auth/callback': 'public',
  'GET /api/auth/google': 'public',
  'GET /api/auth/google/pending': 'public',
  'GET /api/auth/me': 'session',
  'DELETE /api/profile/resume': 'session',
  'GET /api/profile/resume': 'session',
  'GET /api/profile/privacy': 'session',
  'PUT /api/profile/cover': 'session',
  'GET /api/profile/resume/file': 'session',
  'GET /api/profile/resume/review': 'session',
  'GET /api/profile/setup': 'session',
  'GET /api/profile/username-available': 'session',
  'GET /api/profile/users/:userId/cover': 'session',
  'GET /api/posts/types': 'public',
  'GET /api/posts/credits/check':
    'account-types:individual+institution+organization',
  'GET /api/posts/credits/history':
    'account-types:individual+institution+organization',
  'POST /api/auth/org/login': 'public',
  'POST /api/auth/org/register': 'public',
  'POST /api/auth/forgot-password': 'public',
  'POST /api/auth/google/confirm': 'public',
  'POST /api/auth/login': 'public',
  'POST /api/auth/logout': 'session',
  'POST /api/auth/otp/resend': 'public',
  'POST /api/auth/otp/verify': 'public',
  'POST /api/auth/refresh': 'public',
  'POST /api/auth/register': 'public',
  'POST /api/auth/reset-password': 'public',
  'POST /api/profile/resume': 'session',
  'POST /api/profile/resume/review': 'session',
  'PUT /api/profile/privacy': 'session',
  'PUT /api/profile/setup/step-1': 'session',
  'PUT /api/profile/setup/step-2': 'session',
  'PUT /api/profile/setup/step-3': 'session',
  'GET /api/org/profile/': 'account-types:institution+organization',
  'GET /api/org/dashboard/': 'account-types:institution+organization',
  'GET /api/org/post-insights/': 'account-types:institution+organization',
  // People on pages (LinkedIn-style links): signed-in only; admin routes for the page's own admin.
  'GET /api/affiliations/pages': 'session',
  'GET /api/affiliations/pages/:kind/:slug/people': 'session',
  'GET /api/org/people/': 'account-types:institution+organization',
  'DELETE /api/org/people/:userId': 'account-types:institution+organization',
  'GET /api/org/verification/': 'account-types:institution+organization',
  'GET /api/pages/': 'session',
  'GET /api/pages/:kind/:slug': 'session',
  'GET /api/pages/:kind/:slug/logo': 'session',
  'GET /api/platform/organisations': 'platform-admin',
  'POST /api/platform/login': 'public',
  'POST /api/platform/logout': 'platform-admin',
  'POST /api/platform/organisations/:kind/:id/decision': 'platform-admin',
  'PUT /api/org/profile/': 'account-types:institution+organization',
  'PUT /api/org/profile/cover': 'account-types:institution+organization',
  'PUT /api/org/profile/logo': 'account-types:institution+organization',
  // M2-5-PST-03: signed-in only here; the service then requires the account
  // that owns the post (individual owner, or the org/institution's active admin).
  'POST /api/posts/:postId/attachments/': 'session',
  'GET /api/posts/:postId/attachments/': 'session',
  'GET /api/posts/:postId/attachments/:attachmentId/file': 'session',
  'DELETE /api/posts/:postId/attachments/:attachmentId': 'session',
  // Update 2: the owner marks a file open or on request (owner check in the service).
  'PATCH /api/posts/:postId/attachments/:attachmentId/access': 'session',
  // Image uploads (media storage, docs/architecture/media): owner-only.
  'POST /api/media/images/': 'session',
  'GET /api/media/images/:id': 'session',
  'PATCH /api/media/images/:id': 'session',
  'DELETE /api/media/images/:id': 'session',
  // Public display sizes only (dev fallback; Caddy serves them on staging).
  'GET /media/:folder/:a/:b/:id/:version/:file': 'public',
  // The media host's signature check (Caddy forward_auth); one HMAC, no data.
  'GET /media/verify': 'public',
  // A post's pictures (order, captions): only someone who manages the post.
  'GET /api/posts/:postId/images/': 'session',
  'PUT /api/posts/:postId/images/': 'session',
  // M2-5-PST-05: drafts and publish. Signed-in only here; the service resolves the
  // posting account from the session and answers 404 for another account's post.
  'POST /api/posts/drafts': 'session',
  'GET /api/posts/drafts': 'session',
  'GET /api/posts/published': 'session',
  'GET /api/posts/:postId': 'session',
  'PATCH /api/posts/:postId': 'session',
  'DELETE /api/posts/:postId': 'session',
  'POST /api/posts/:postId/publish': 'session',
  // M2-5-PST-09 feed: signed-in members read published posts of everyone;
  // drafts of nobody (the service's own rule, one visibility function).
  'GET /api/feed/': 'session',
  'GET /api/feed/counts': 'session',
  'GET /api/feed/page/:kind/:slug': 'session',
  'GET /api/feed/:postId': 'session',
  'GET /api/feed/:postId/attachments/:attachmentId/file': 'session',
  'GET /api/feed/:postId/attachments/:attachmentId/image': 'session',
  // Phase 1: the ONE image an author designates as the post's public preview.
  // Public on purpose (shown to signed-out visitors and on NDA posts); serves
  // only a clean image of a published, public-audience post.
  'GET /api/feed/:postId/public-preview': 'public',
  'POST /api/feed/:postId/like': 'session',
  // Apply to a job or internship opening (opening type and "not your own post" checked in the service).
  'POST /api/feed/:postId/apply': 'session',
  // The Apply tab: the applicant's details saved with the application (same checks as above).
  'POST /api/feed/:postId/apply-with-details': 'session',
  'DELETE /api/feed/:postId/like': 'session',
  'POST /api/feed/:postId/reshare': 'session',
  'DELETE /api/feed/:postId/reshare': 'session',
  'GET /api/feed/:postId/comments': 'session',
  'POST /api/feed/:postId/comments': 'session',
  'DELETE /api/feed/:postId/comments/:commentId': 'session',
  // Update 4: one level of replies under a top-level comment.
  'GET /api/feed/:postId/comments/:commentId/replies': 'session',
  'POST /api/feed/:postId/comments/:commentId/replies': 'session',
  // Update 2: document access. Asking needs a verified email (checked in the
  // service); deciding needs to manage the post; downloading needs a token
  // AND the same person's session.
  'GET /api/feed/:postId/attachments/:attachmentId/access': 'session',
  'POST /api/feed/:postId/attachments/:attachmentId/access-requests': 'session',
  'POST /api/feed/:postId/attachments/:attachmentId/download-token': 'session',
  'GET /api/documents/download': 'session',
  'GET /api/document-access/requests': 'session',
  'POST /api/document-access/requests/:requestId/approve': 'session',
  'POST /api/document-access/requests/:requestId/reject': 'session',
  'POST /api/document-access/requests/:requestId/revoke': 'session',
  // NDA gating (objective #5): signed-in only here; the service resolves the
  // post owner from the row and answers 404 for anyone else.
  'POST /api/feed/:postId/nda': 'session',
  'GET /api/nda/requests': 'session',
  'POST /api/nda/requests/:agreementId/approve': 'session',
  'POST /api/nda/requests/:agreementId/revoke': 'session',
  'GET /api/me/post-stats': 'session',
  'GET /api/me/activity': 'session',
  // Own sign-in details: signed-in only; each route acts on the session's own user,
  // and changes need the current password or a code sent to the new address.
  'POST /api/notifications/unsubscribe': 'public',
  'GET /api/people/:username': 'session',
  'GET /api/people/discover/:role': 'session',
  'GET /api/search/suggest': 'session',
  'GET /api/search': 'session',
  'GET /api/people/search/suggest': 'session',
  'GET /api/people/search': 'session',
  'GET /people/search/suggest': 'session',
  'GET /people/search': 'session',
  'GET /api/notifications/': 'session',
  'GET /api/notifications/unread-count': 'session',
  'GET /api/notifications/preferences': 'session',
  'PUT /api/notifications/preferences': 'session',
  // M2-6-16A: the browser tells the server the person did something, so the
  // idle window measures real activity rather than polling.
  'POST /api/session/activity': 'session',
  'POST /api/notifications/mark-all-read': 'session',
  'POST /api/notifications/clear-all': 'session',
  'DELETE /api/notifications/:id': 'session',
  'PUT /api/notifications/:id/read': 'session',
  'GET /api/relationships/': 'session',
  'GET /api/relationships/connections': 'session',
  'GET /api/relationships/connections/summary': 'session',
  'GET /api/relationships/pending': 'session',
  'GET /api/relationships/suggestions': 'session',
  'GET /api/relationships/blocked': 'session',
  'GET /api/relationships/statuses': 'session',
  'GET /api/relationships/status/:userId': 'session',
  'GET /api/relationships/context/:userId': 'session',
  'POST /api/relationships/request/:userId': 'session',
  'POST /api/relationships/block/:userId': 'session',
  // Messaging: every route is the session user's own; a thread they are not in is 404.
  'GET /api/messaging/conversations': 'session',
  'POST /api/messaging/conversations': 'session',
  'GET /api/messaging/conversations/:id': 'session',
  'POST /api/messaging/conversations/:id/messages': 'session',
  'PATCH /api/messaging/conversations/:id/messages/:messageId': 'session',
  'DELETE /api/messaging/conversations/:id/messages/:messageId': 'session',
  'POST /api/messaging/conversations/:id/typing': 'session',
  'POST /api/messaging/conversations/:id/mute': 'session',
  'POST /api/messaging/conversations/:id/archive': 'session',
  'POST /api/messaging/conversations/:id/attachments': 'session',
  'GET /api/messaging/conversations/:id/attachments/:attachmentId/file': 'session',
  'POST /api/messaging/conversations/:id/read': 'session',
  'POST /api/messaging/conversations/:id/clear': 'session',
  'POST /api/messaging/conversations/:id/accept': 'session',
  'POST /api/messaging/conversations/:id/decline': 'session',
  'POST /api/messaging/conversations/:id/report': 'session',
  'POST /api/messaging/conversations/:id/block': 'session',
  'GET /api/messaging/unread': 'session',
  'GET /api/messaging/can-message/:userId': 'session',
  'GET /api/messaging/settings': 'session',
  'PATCH /api/messaging/settings': 'session',
  'POST /api/messaging/heartbeat': 'session',
  'DELETE /api/relationships/block/:userId': 'session',
  'DELETE /api/relationships/connection/:userId': 'session',
  'POST /api/relationships/:id/accept': 'session',
  'POST /api/relationships/:id/decline': 'session',
  'POST /api/relationships/:id/withdraw': 'session',
  'GET /api/orgs/following': 'session',
  'GET /api/notification-rules/': 'session',
  'GET /api/notification-rules/lookup': 'session',
  'GET /api/notification-rules/history': 'session',
  'POST /api/notification-rules/parse': 'session',
  'POST /api/notification-rules/': 'session',
  'PUT /api/notification-rules/:id': 'session',
  'DELETE /api/notification-rules/:id': 'session',
  'GET /api/orgs/by-post/:postId/follow': 'session',
  'POST /api/orgs/by-post/:postId/follow': 'session',
  'DELETE /api/orgs/by-post/:postId/follow': 'session',
  'GET /api/orgs/:orgId/follow': 'session',
  'POST /api/orgs/:orgId/follow': 'session',
  'DELETE /api/orgs/:orgId/follow': 'session',
  'PATCH /api/account/name': 'session',
  'PUT /api/account/date-of-birth': 'session',
  'POST /api/account/delete': 'session',
  'POST /api/account/password': 'session',
  'POST /api/account/contact/send-code': 'session',
  'POST /api/account/contact/verify': 'session',
  'GET /api/account/emails/': 'session',
  'POST /api/account/emails/': 'session',
  'POST /api/account/emails/:id/resend': 'session',
  'POST /api/account/emails/:id/verify': 'session',
  'POST /api/account/emails/:id/primary': 'session',
  'DELETE /api/account/emails/:id': 'session',
  // Login activity (M2-6-12): the person's own sessions and sign-ins.
  'GET /api/account/sessions': 'session',
  // Member typeahead (name, handle, picture, affiliation only).
  'GET /api/account/suggest': 'session',
  'DELETE /api/account/sessions/:id': 'session',
  'DELETE /api/account/sessions': 'session',
  'GET /api/account/login-activity': 'session',
  // The devices this person remembered (M2-6-18B).
  'GET /api/account/trusted-devices': 'session',
  'DELETE /api/account/trusted-devices/:id': 'session',
  'DELETE /api/account/trusted-devices': 'session',
  // In-app applications: individuals apply and see their own; entity admins
  // see their own account's received applications (bound to the post).
  'POST /api/applications/': 'account-types:individual',
  'GET /api/applications/state': 'account-types:individual',
  'GET /api/applications/sent': 'account-types:individual',
  'POST /api/applications/:id/withdraw': 'account-types:individual',
  'GET /api/applications/received': 'account-types:institution+organization',
  'PATCH /api/applications/:id': 'account-types:institution+organization',
  'GET /api/applications/:id/resume': 'account-types:institution+organization',
  // Organisation and institution logos: the account is resolved from the
  // session (active admin of that account), individuals and non-admins 403.
  // The file is never served until a malware scan moves it to the clean area.
  'GET /api/org/logo/': 'account-types:institution+organization',
  'POST /api/org/logo/': 'account-types:institution+organization',
  'DELETE /api/org/logo/': 'account-types:institution+organization',
  // Institution academic lists (departments and courses & programmes): the
  // institution comes from the session; individuals get 403, as do organisations.
  'GET /api/institution/academic/': 'institution-admin',
  'PUT /api/institution/academic/patents': 'institution-admin',
  'POST /api/institution/academic/departments': 'institution-admin',
  'PATCH /api/institution/academic/departments/:id': 'institution-admin',
  'DELETE /api/institution/academic/departments/:id': 'institution-admin',
  'POST /api/institution/academic/courses': 'institution-admin',
  'PATCH /api/institution/academic/courses/:id': 'institution-admin',
  'DELETE /api/institution/academic/courses/:id': 'institution-admin',
  // Institution associations (consented, both sides). The person's side is for
  // personal accounts; the institution's side for its own approved admin.
  'GET /api/associations/': 'account-types:individual',
  'GET /api/associations/institution/:slug': 'account-types:individual',
  'POST /api/associations/': 'account-types:individual',
  'POST /api/associations/:id/accept': 'account-types:individual',
  'POST /api/associations/:id/decline': 'account-types:individual',
  'POST /api/associations/:id/withdraw': 'account-types:individual',
  'GET /api/institution/associations/': 'institution-admin',
  'GET /api/institution/associations/candidates': 'institution-admin',
  'GET /api/institution/associations/directory': 'institution-admin',
  'POST /api/institution/associations/invite': 'institution-admin',
  'POST /api/institution/associations/:id/approve': 'institution-admin',
  'POST /api/institution/associations/:id/reject': 'institution-admin',
  'POST /api/institution/associations/:id/remove': 'institution-admin',
  'PATCH /api/institution/associations/:id': 'institution-admin',
  'PATCH /api/institution/associations/:id/details': 'institution-admin',
};

const allRoutes = (): RouteInfo[] =>
  AUDITED_CONTROLLERS.flatMap((entry) => {
    const prefix =
      (Reflect.getMetadata(PATH_METADATA, entry.controller) as string) ?? '';
    return routesOf(entry.controller, prefix);
  });

const inventoryOf = (): Record<string, string> => {
  const inventory: Record<string, string> = {};
  for (const route of allRoutes()) {
    inventory[`${route.method} ${route.path}`] = route.protection;
  }
  return inventory;
};

describe('Route inventory (M2-4-02 permission audit)', () => {
  it('audits every *.controller.ts file under apps/ and libs/', () => {
    expect([...new Set(SOURCE_DIRS.flatMap((dir) => listControllerFiles(dir)))].sort()).toEqual(
      [...new Set(AUDITED_CONTROLLERS.map((entry) => entry.file))].sort(),
    );
  });

  it('lists every route with an explicit protection mode', () => {
    expect(inventoryOf()).toEqual(EXPECTED_ROUTES);
  });

  it('every session route is covered by the global SessionGuard', () => {
    const sessionRoutes = allRoutes().filter(
      (route) => route.protection === 'session',
    );
    expect(sessionRoutes.length).toBeGreaterThan(0);
    for (const route of sessionRoutes) {
      expect(route.isPublic).toBe(false);
    }
  });

  it('no route is unclassified: protection is one of the known modes', () => {
    const known = new Set([
      'public',
      'session',
      'platform-admin',
      'org-admin',
      'institution-admin',
    ]);
    for (const route of allRoutes()) {
      expect(
        known.has(route.protection) ||
          route.protection.startsWith('account-types:'),
      ).toBe(true);
    }
  });
});
