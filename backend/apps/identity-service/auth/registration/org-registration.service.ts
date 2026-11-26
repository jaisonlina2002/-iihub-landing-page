import { uniqueSlug } from '../../../organization-service/organisation/slug';
import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { hash } from 'bcryptjs';

import { AuditService } from '../../../../libs/audit/audit.service';
import { grantSignupCredits } from '../../../feed-service/posts/signup-credits';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { OtpService } from '../../otp/otp.service';
import { EmailDomainListService } from '../../emails/email-domain-list.service';
import { emailProvedAsSecondary } from '../../emails/email-ownership';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type { OrgRegisterDto } from '../dto/org-register.dto';
import {
  ORG_STATUS,
  emailDomain,
  organisationDomain,
  isInstitutionFormType,
  splitContactName,
} from './org-registration.constants';
import {
  ACCOUNT_STATES,
  BCRYPT_COST,
  INDIA_COUNTRY_CODE,
  REGISTRATION_MESSAGES,
  TERMS_VERSION,
} from './registration.constants';
import { generateUsername, type RequestContext } from './registration.service';

export interface OrgRegistrationResult {
  userId: string;
  /** The organisation id, or the institution id for a college / research institute. */
  orgId: string;
  /** 'failed' means the account exists but the admin must use Resend. */
  verification: 'sent' | 'failed';
}

const isUniqueViolation = (
  error: unknown,
  field: 'email' | 'phone' | 'username',
): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  // Classic engine: meta.target; the pg driver adapter nests the constraint
  // name in meta.driverAdapterError (same handling as RegistrationService).
  JSON.stringify(error.meta ?? {}).includes(field);

/**
 * M2-4-06: creates the organisation and its one admin, and approves the
 * organisation when the admin proves control of the work-email domain.
 *
 * One email = one account, one admin per organisation (both also enforced by
 * the database). Any valid email may register (open sign-up): a work address
 * records its domain on the organisation, a free-mail address records none,
 * and several organisations may share a domain. The code sent to the address
 * proves the admin owns it, and a correct code moves the organisation from
 * pending_approval to approved (see RegistrationService.completeEmailVerification).
 * The only difference a work address makes is the admin's verified tick
 * (DomainVerificationService).
 */
@Injectable()
export class OrgRegistrationService {
  private readonly logger = new Logger(OrgRegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly otp: OtpService,
    private readonly domains: EmailDomainListService,
  ) {}

  /**
   * Which door a credential-checked account belongs to. 'organization' and
   * 'institution' mean an admin whose organisation / institution is approved
   * and is allowed in (both sign in on this door); 'not-approved' is an admin
   * whose organisation or institution is not (rejected or suspended); anything
   * else is another kind of account.
   */
  async loginKind(
    userId: string,
  ): Promise<'organization' | 'institution' | 'not-approved' | 'other'> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true },
    });
    if (user?.accountType === 'organization') {
      const membership = await this.prisma.orgMember.findFirst({
        where: {
          userId,
          status: 'active',
          role: 'admin',
          org: { status: ORG_STATUS.APPROVED, deletedAt: null },
        },
        select: { id: true },
      });
      return membership ? 'organization' : 'not-approved';
    }
    if (user?.accountType === 'institution') {
      const membership = await this.prisma.institutionMember.findFirst({
        where: {
          userId,
          status: 'active',
          role: 'admin',
          institution: { status: ORG_STATUS.APPROVED, deletedAt: null },
        },
        select: { id: true },
      });
      return membership ? 'institution' : 'not-approved';
    }
    return 'other';
  }

  async register(
    dto: OrgRegisterDto,
    context: RequestContext = {},
  ): Promise<OrgRegistrationResult> {
    // Colleges and research institutes use this door too but are stored as
    // institutions (M2-5-02). The form value is the stored value: no mapping.
    const isInstitution = isInstitutionFormType(dto.organisationType);
    const orgType = dto.organisationType;

    // Open sign-up: any valid email. A work address records its domain (a
    // shared test mailbox domain is recorded per mailbox, see
    // organisationDomain); a free-mail address records none.
    if (await emailProvedAsSecondary(this.prisma, dto.email)) {
      throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
    }
    const mailboxDomain = emailDomain(dto.email);
    const domain =
      mailboxDomain && (await this.domains.isWorkDomain(mailboxDomain)) ? organisationDomain(dto.email) : null;

    const passwordHash = await hash(dto.password, BCRYPT_COST);
    const phone = `${INDIA_COUNTRY_CODE}${dto.mobile}`;
    const { firstName, lastName } = splitContactName(dto.contactPersonName);
    const fullName = dto.contactPersonName.trim().slice(0, 150);

    let ids: { userId: string; orgId: string };
    for (let attempt = 1; ; attempt += 1) {
      try {
        // One transaction: the user, the organisation and the admin link are
        // created together or not at all.
        ids = await this.prisma.$transaction(
          async (tx) => {
            const username = await generateUsername(
              firstName,
              lastName,
              async (candidate) =>
                Boolean(
                  await tx.user.findFirst({
                    where: { username: candidate },
                    select: { id: true },
                  }),
                ),
            );

            const user = await tx.user.create({
              data: {
                fullName,
                firstName,
                lastName,
                username,
                email: dto.email,
                authProvider: 'email',
                passwordHash,
                accountRole: [],
                accountType: isInstitution ? 'institution' : 'organization',
                accountState: ACCOUNT_STATES.PENDING_VERIFICATION,
                phone,
                consentAt: new Date(),
                termsVersion: TERMS_VERSION,
              },
              select: { id: true },
            });

            const entity = isInstitution
              ? await this.createInstitution(tx, dto, domain, user.id)
              : await this.createOrganisation(tx, dto, domain, orgType, user.id);
            const entityType = isInstitution ? 'institution' : 'organization';
            // Staging only (SIGNUP_CREDITS): starter credits on the organisation's
            // own account, which is what its posts are charged to.
            await grantSignupCredits(tx, entity.id, process.env, entityType);

            await this.audit.logAction(
              {
                actorId: user.id,
                actorType: 'user',
                action: 'org_register',
                entityType,
                entityId: entity.id,
                newValue: {
                  email: dto.email,
                  domain,
                  orgType,
                  formType: dto.organisationType,
                  status: ORG_STATUS.PENDING_APPROVAL,
                  termsAccepted: true,
                  termsVersion: TERMS_VERSION,
                },
                ipAddress: context.ipAddress,
                userAgent: context.userAgent,
              },
              tx,
            );

            // Soft flag, never a refusal: two real organisations can share a
            // name. It is only a signal for the platform admins' later review.
            const sameName = await this.findSameName(
              tx,
              dto.organisationName,
              entity.id,
              isInstitution,
            );
            if (sameName) {
              await this.audit.logAction(
                {
                  actorId: user.id,
                  actorType: 'system',
                  action: 'org_duplicate_name_flag',
                  entityType,
                  entityId: entity.id,
                  newValue: { legalName: dto.organisationName, otherOrgId: sameName },
                  ipAddress: context.ipAddress,
                  userAgent: context.userAgent,
                },
                tx,
              );
            }

            return { userId: user.id, orgId: entity.id };
          },
          // 60s: the same headroom as the individual sign-up — user + org +
          // duplicate-name audit inside one transaction on a slow database.
          { timeout: 60_000 },
        );
        break;
      } catch (error) {
        if (isUniqueViolation(error, 'phone')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
        }
        if (isUniqueViolation(error, 'email')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
        }
        if (isUniqueViolation(error, 'username') && attempt < 3) {
          continue;
        }
        throw error;
      }
    }

    return {
      ...ids,
      verification: await this.sendVerificationCode(
        ids.userId,
        dto.email,
        phone,
        firstName,
      ),
    };
  }

  private async createOrganisation(
    tx: Prisma.TransactionClient,
    dto: OrgRegisterDto,
    domain: string | null,
    orgType: string,
    userId: string,
  ): Promise<{ id: string }> {
    const slug = await uniqueSlug(
      dto.organisationName,
      async (candidate) =>
        (await tx.organization.findUnique({ where: { slug: candidate }, select: { id: true } })) !== null,
    );
    const org = await tx.organization.create({
      data: {
        legalName: dto.organisationName,
        slug,
        domain,
        website: dto.website ?? null,
        orgType,
        status: ORG_STATUS.PENDING_APPROVAL,
        createdBy: userId,
      },
      select: { id: true },
    });
    await tx.orgMember.create({
      data: {
        orgId: org.id,
        userId,
        role: 'admin',
        status: 'active',
        designation: dto.designation,
      },
    });
    return org;
  }

  /** A college or research institute: its own table, one active admin. */
  private async createInstitution(
    tx: Prisma.TransactionClient,
    dto: OrgRegisterDto,
    domain: string | null,
    userId: string,
  ): Promise<{ id: string }> {
    const slug = await uniqueSlug(
      dto.organisationName,
      async (candidate) =>
        (await tx.institution.findUnique({
          where: { slug: candidate },
          select: { institutionId: true },
        })) !== null,
    );
    const institution = await tx.institution.create({
      data: {
        name: dto.organisationName,
        slug,
        type: dto.organisationType,
        status: ORG_STATUS.PENDING_APPROVAL,
        domain,
        website: dto.website ?? null,
        contactEmail: dto.email,
        createdBy: userId,
      },
      select: { institutionId: true },
    });
    await tx.institutionMember.create({
      data: {
        institutionId: institution.institutionId,
        userId,
        role: 'admin',
        status: 'active',
        designation: dto.designation,
      },
    });
    return { id: institution.institutionId };
  }

  private async findSameName(
    tx: Prisma.TransactionClient,
    name: string,
    ownId: string,
    isInstitution: boolean,
  ): Promise<string | null> {
    const equalsName = { equals: name, mode: 'insensitive' as const };
    if (isInstitution) {
      const other = await tx.institution.findFirst({
        where: { name: equalsName, deletedAt: null, institutionId: { not: ownId } },
        select: { institutionId: true },
      });
      return other?.institutionId ?? null;
    }
    const other = await tx.organization.findFirst({
      where: { legalName: equalsName, deletedAt: null, id: { not: ownId } },
      select: { id: true },
    });
    return other?.id ?? null;
  }

  /**
   * The row is already committed, so a delivery failure must not fail the
   * request - the admin would retry and get 409. Report it and let them Resend.
   */
  private async sendVerificationCode(
    userId: string,
    email: string,
    phone: string,
    greetingName: string,
  ): Promise<OrgRegistrationResult['verification']> {
    try {
      await this.otp.issue(email, { mobile: phone, name: greetingName });
      return 'sent';
    } catch (error) {
      this.logger.error(
        `Verification code for new organisation admin ${userId} could not be sent: ${(error as Error).message}`,
      );
      return 'failed';
    }
  }
}
