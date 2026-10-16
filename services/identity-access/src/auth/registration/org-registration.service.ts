import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { hash } from 'bcryptjs';

import { AuditService } from '../../audit/audit.service';
import { Prisma } from '../../generated/prisma/client';
import { OtpService } from '../../otp/otp.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { OrgRegisterDto } from '../dto/org-register.dto';
import {
  INSTITUTION_FORM_TYPES,
  ORGANISATION_TYPE_TO_ORG_TYPE,
  ORG_MESSAGES,
  ORG_STATUS,
  emailDomain,
  isFreeMailDomain,
  splitContactName,
  type OrganisationFormType,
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
  orgId: string;
  /** 'failed' means the account exists but the admin must use Resend. */
  verification: 'sent' | 'failed';
}

const isUniqueViolation = (
  error: unknown,
  field: 'email' | 'phone' | 'username' | 'domain',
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
 * One email = one account, one domain = one organisation, one admin per
 * organisation (all three also enforced by the database). Verification is by
 * work-email domain only: the code goes to the address on the organisation's
 * own domain, and a correct code moves the organisation from
 * pending_approval to approved (see RegistrationService.completeEmailVerification).
 */
@Injectable()
export class OrgRegistrationService {
  private readonly logger = new Logger(OrgRegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly otp: OtpService,
  ) {}

  /** True when an organisation or an institution already owns the domain. */
  async isDomainTaken(domain: string): Promise<boolean> {
    const where = { equals: domain, mode: 'insensitive' as const };
    const [org, institution] = await Promise.all([
      this.prisma.organization.findFirst({
        where: { domain: where, deletedAt: null },
        select: { id: true },
      }),
      this.prisma.institution.findFirst({
        where: { domain: where, deletedAt: null },
        select: { institutionId: true },
      }),
    ]);
    return Boolean(org || institution);
  }

  /**
   * Which door a credential-checked account belongs to. 'organization' means
   * an organisation admin whose organisation is approved and is allowed in;
   * 'not-approved' is an organisation admin whose organisation is not (rejected
   * or suspended); anything else is another kind of account.
   */
  async loginKind(
    userId: string,
  ): Promise<'organization' | 'not-approved' | 'other'> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true },
    });
    if (user?.accountType !== 'organization') return 'other';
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

  async register(
    dto: OrgRegisterDto,
    context: RequestContext = {},
  ): Promise<OrgRegistrationResult> {
    if ((INSTITUTION_FORM_TYPES as readonly string[]).includes(dto.organisationType)) {
      throw new BadRequestException(ORG_MESSAGES.INSTITUTION_TYPE);
    }
    const orgType =
      ORGANISATION_TYPE_TO_ORG_TYPE[dto.organisationType as OrganisationFormType];

    const domain = emailDomain(dto.email);
    if (!domain || isFreeMailDomain(domain)) {
      throw new BadRequestException(ORG_MESSAGES.WORK_EMAIL);
    }
    if (await this.isDomainTaken(domain)) {
      throw new ConflictException(ORG_MESSAGES.DUPLICATE_DOMAIN);
    }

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
                accountType: 'organization',
                accountState: ACCOUNT_STATES.PENDING_VERIFICATION,
                phone,
                consentAt: new Date(),
                termsVersion: TERMS_VERSION,
              },
              select: { id: true },
            });

            const org = await tx.organization.create({
              data: {
                legalName: dto.organisationName,
                domain,
                website: dto.website ?? null,
                orgType,
                status: ORG_STATUS.PENDING_APPROVAL,
                createdBy: user.id,
              },
              select: { id: true },
            });

            await tx.orgMember.create({
              data: {
                orgId: org.id,
                userId: user.id,
                role: 'admin',
                status: 'active',
                designation: dto.designation,
              },
            });

            await this.audit.logAction(
              {
                actorId: user.id,
                actorType: 'user',
                action: 'org_register',
                entityType: 'organization',
                entityId: org.id,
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
            const sameName = await tx.organization.findFirst({
              where: {
                legalName: { equals: dto.organisationName, mode: 'insensitive' },
                deletedAt: null,
                id: { not: org.id },
              },
              select: { id: true },
            });
            if (sameName) {
              await this.audit.logAction(
                {
                  actorId: user.id,
                  actorType: 'system',
                  action: 'org_duplicate_name_flag',
                  entityType: 'organization',
                  entityId: org.id,
                  newValue: { legalName: dto.organisationName, otherOrgId: sameName.id },
                  ipAddress: context.ipAddress,
                  userAgent: context.userAgent,
                },
                tx,
              );
            }

            return { userId: user.id, orgId: org.id };
          },
          { timeout: 15_000 },
        );
        break;
      } catch (error) {
        if (isUniqueViolation(error, 'phone')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
        }
        if (isUniqueViolation(error, 'email')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
        }
        // Lost a race for the same domain between the check above and the insert.
        if (isUniqueViolation(error, 'domain')) {
          throw new ConflictException(ORG_MESSAGES.DUPLICATE_DOMAIN);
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
