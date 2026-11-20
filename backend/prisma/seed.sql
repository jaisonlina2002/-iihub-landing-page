-- M2-4-01 seed: a demo individual, one organisation admin, one institution
-- admin and one platform admin. Fixed ids make the whole file idempotent
-- (ON CONFLICT ... DO NOTHING everywhere) and let the membership rows key
-- off them without CTE juggling.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) Demo individual. account_role is text[] of personas; username follows
--    the ^[a-z][a-z0-9._]{2,29}$ CHECK (generated properly at sign-up from
--    M2-4-03 on - this row just gives the dev DB a handle).
INSERT INTO users (user_id, full_name, first_name, email, auth_provider, password_hash,
                   account_role, verification_badge, account_state, email_verified,
                   account_type, consent_at, username, updated_at)
VALUES (gen_random_uuid(), 'Seed Dev User', 'Seed', 'seed@iihub.dev', 'email',
        crypt('Seed@12345', gen_salt('bf', 10)), ARRAY['student']::text[], false, 'active',
        true, 'individual', now(), 'seed.dev', now())
ON CONFLICT (email) DO NOTHING;

-- 2) Demo organisation (domain-only verification world: one domain = one
--    organisation) and its ONE admin, linked through org_members.
INSERT INTO organizations (id, legal_name, domain, org_type, status, city, tagline,
                           industry, size_band, founded_year, contact_email, slug, created_at)
VALUES ('a1000000-0000-4000-8000-000000000001', 'Acme Labs Pvt Ltd', 'acme.test',
        'company', 'approved', 'Bengaluru', 'Build tools for builders',
        'Software', '11-50', 2019, 'hello@acme.test', 'acme-labs', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO users (user_id, full_name, first_name, email, auth_provider, password_hash,
                   account_role, verification_badge, account_state, email_verified,
                   account_type, consent_at, username, updated_at)
VALUES ('a1000000-0000-4000-8000-000000000002', 'Acme Admin', 'Acme',
        'orgadmin@acme.test', 'email',
        crypt('OrgAdmin@12345', gen_salt('bf', 10)), ARRAY[]::text[], false, 'active',
        true, 'organization', now(), 'org.admin.demo', now())
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO org_members (id, org_id, user_id, role, status, designation, joined_at)
VALUES ('a1000000-0000-4000-8000-000000000003',
        'a1000000-0000-4000-8000-000000000001',
        'a1000000-0000-4000-8000-000000000002',
        'admin', 'active', 'Founder', now())
ON CONFLICT (id) DO NOTHING;

-- 3) Demo institution and its ONE admin.
INSERT INTO institutions (institution_id, name, type, status, city, state, domain,
                          established_year, contact_email, slug, created_at)
VALUES ('a1000000-0000-4000-8000-000000000004', 'Greenfield College of Engineering',
        'college', 'approved', 'Kochi', 'Kerala', 'college.test',
        1998, 'contact@college.test', 'greenfield-college', now())
ON CONFLICT (institution_id) DO NOTHING;

INSERT INTO users (user_id, full_name, first_name, email, auth_provider, password_hash,
                   account_role, verification_badge, account_state, email_verified,
                   account_type, consent_at, username, updated_at)
VALUES ('a1000000-0000-4000-8000-000000000005', 'Institution Admin', 'Institution',
        'admin@college.test', 'email',
        crypt('InstAdmin@12345', gen_salt('bf', 10)), ARRAY[]::text[], false, 'active',
        true, 'institution', now(), 'inst.admin.demo', now())
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO institution_members (id, institution_id, user_id, role, status,
                                 designation, joined_at)
VALUES ('a1000000-0000-4000-8000-000000000006',
        'a1000000-0000-4000-8000-000000000004',
        'a1000000-0000-4000-8000-000000000005',
        'admin', 'active', 'Principal', now())
ON CONFLICT (id) DO NOTHING;

-- 4) Platform super admin - its own table, own sign-in, never a users row.
INSERT INTO platform_admins (id, email, full_name, password_hash, role, status, created_at, updated_at)
VALUES ('a1000000-0000-4000-8000-000000000007', 'superadmin@iihub.dev',
        'Platform Super Admin',
        crypt('SuperAdmin@12345', gen_salt('bf', 10)), 'super_admin', 'active', now(), now())
ON CONFLICT (id) DO NOTHING;
