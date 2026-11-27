-- Search benchmark seed. Separate DB only. Do not run on staging/production.
-- Creates 100k people, 10k orgs & institutions (5k + 5k), 1M posts,
-- ~150 accepted connections/user (~7.5M rows), ~1% blocked pairs, ~10% minors,
-- private profiles, institution-only posts, ~2% NDA-gated posts + NDA rows,
-- education/employment rows, and named principals (adult, minor, org_manager).
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 5k organizations (10000000-0000-4000-8000-000000000001 .. 5000)
INSERT INTO organizations (id, legal_name, domain, org_type, status, verified, city, slug, created_at, updated_at)
SELECT
  ('10000000-0000-4000-8000-' || lpad(to_hex(gs), 12, '0'))::uuid,
  CASE
    WHEN gs % 20 = 0 THEN 'José Org ' || gs::text
    WHEN gs % 20 = 1 THEN 'Builder Org ' || gs::text
    ELSE 'Org ' || gs::text
  END,
  'org' || gs::text || '.example.test',
  'startup',
  'approved',
  (gs % 10 = 0),
  CASE WHEN gs % 5 = 0 THEN 'Chennai' WHEN gs % 5 = 1 THEN 'Bengaluru' WHEN gs % 5 = 2 THEN 'Mumbai' WHEN gs % 5 = 3 THEN 'Delhi' ELSE 'Pune' END,
  'org-' || gs::text,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval
FROM generate_series(1, 5000) gs
ON CONFLICT DO NOTHING;

-- 5k institutions (20000000-0000-4000-8000-000000000001 .. 5000)
INSERT INTO institutions (institution_id, name, type, status, verified, city, slug, created_at, updated_at)
SELECT
  ('20000000-0000-4000-8000-' || lpad(to_hex(gs), 12, '0'))::uuid,
  CASE
    WHEN gs % 20 = 0 THEN 'José Institution ' || gs::text
    WHEN gs % 20 = 1 THEN 'Builder Institution ' || gs::text
    ELSE 'Institution ' || gs::text
  END,
  'university',
  'approved',
  (gs % 10 = 0),
  CASE WHEN gs % 5 = 0 THEN 'Chennai' WHEN gs % 5 = 1 THEN 'Bengaluru' WHEN gs % 5 = 2 THEN 'Mumbai' WHEN gs % 5 = 3 THEN 'Delhi' ELSE 'Pune' END,
  'inst-' || gs::text,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval
FROM generate_series(1, 5000) gs
ON CONFLICT DO NOTHING;

-- 100k people (00000000-0000-4000-8000-000000000001 .. 100000)
-- Principals:
--   person1  (...0001): adult principal (public, inst-1, Bengaluru)
--   person2  (...0002): org manager principal (admin of org-1)
--   person10 (...000a): minor principal (date_of_birth 2012-01-01)
INSERT INTO users (
  user_id, full_name, first_name, last_name, email, auth_provider, account_role, verification_badge,
  account_state, created_at, updated_at, email_verified, account_type, consent_at, username,
  location, skills, visibility, deleted_at, date_of_birth, institution_id
)
SELECT
  ('00000000-0000-4000-8000-' || lpad(to_hex(gs), 12, '0'))::uuid,
  CASE
    WHEN gs % 25 = 1 AND gs > 10 THEN 'José Person ' || gs::text
    WHEN gs % 25 = 2 AND gs > 10 THEN 'Builder Person ' || gs::text
    ELSE 'Person ' || gs::text
  END,
  'Person',
  gs::text,
  'person' || gs::text || '@example.test',
  'email',
  ARRAY['student']::text[],
  (gs % 20 = 0),
  'active',
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval,
  true,
  'individual',
  now() - ((gs % 365) || ' days')::interval,
  'person' || gs::text,
  CASE WHEN gs % 5 = 0 THEN 'Chennai' WHEN gs % 5 = 1 THEN 'Bengaluru' WHEN gs % 5 = 2 THEN 'Mumbai' WHEN gs % 5 = 3 THEN 'Delhi' ELSE 'Pune' END,
  ARRAY['python','search']::text[],
  CASE WHEN gs > 10 AND gs % 20 = 0 THEN 'private' ELSE 'public' END,
  NULL,
  CASE WHEN gs % 10 = 0 THEN date '2012-01-01' ELSE date '1995-01-01' END,
  ('20000000-0000-4000-8000-' || lpad(to_hex(((gs - 1) % 5000) + 1), 12, '0'))::uuid
FROM generate_series(1, 100000) gs
ON CONFLICT DO NOTHING;

-- Org manager principal: person2 is active admin of org-1
INSERT INTO org_members (id, org_id, user_id, role, status, joined_at)
VALUES (
  gen_random_uuid(),
  '10000000-0000-4000-8000-000000000001'::uuid,
  '00000000-0000-4000-8000-000000000002'::uuid,
  'admin',
  'active',
  now()
)
ON CONFLICT DO NOTHING;

-- Education & employment rows with shared institutions and orgs
INSERT INTO user_education (id, user_id, institution_name, institution_id, qualification_level, source, review_state)
SELECT
  gen_random_uuid(),
  ('00000000-0000-4000-8000-' || lpad(to_hex(gs), 12, '0'))::uuid,
  CASE
    WHEN (((gs - 1) % 5000) + 1) % 20 = 0 THEN 'José Institution ' || (((gs - 1) % 5000) + 1)::text
    WHEN (((gs - 1) % 5000) + 1) % 20 = 1 THEN 'Builder Institution ' || (((gs - 1) % 5000) + 1)::text
    ELSE 'Institution ' || (((gs - 1) % 5000) + 1)::text
  END,
  ('20000000-0000-4000-8000-' || lpad(to_hex(((gs - 1) % 5000) + 1), 12, '0'))::uuid,
  'bachelor',
  'manual',
  'active'
FROM generate_series(1, 100000) gs
ON CONFLICT DO NOTHING;

INSERT INTO user_employment (id, user_id, organisation_name, organization_id, title, source, review_state)
SELECT
  gen_random_uuid(),
  ('00000000-0000-4000-8000-' || lpad(to_hex(gs), 12, '0'))::uuid,
  CASE
    WHEN (((gs - 1) % 5000) + 1) % 20 = 0 THEN 'José Org ' || (((gs - 1) % 5000) + 1)::text
    WHEN (((gs - 1) % 5000) + 1) % 20 = 1 THEN 'Builder Org ' || (((gs - 1) % 5000) + 1)::text
    ELSE 'Org ' || (((gs - 1) % 5000) + 1)::text
  END,
  ('10000000-0000-4000-8000-' || lpad(to_hex(((gs - 1) % 5000) + 1), 12, '0'))::uuid,
  'Engineer',
  'manual',
  'active'
FROM generate_series(1, 100000) gs
ON CONFLICT DO NOTHING;

-- ~150 accepted connections per user on average (75 outgoing + 75 incoming = 7.5M rows), including mutuals
INSERT INTO user_connections (id, requester_id, addressee_id, status, source, created_at, updated_at)
SELECT
  gen_random_uuid(),
  ('00000000-0000-4000-8000-' || lpad(to_hex(u), 12, '0'))::uuid,
  ('00000000-0000-4000-8000-' || lpad(to_hex(((u + k - 1) % 100000) + 1), 12, '0'))::uuid,
  'accepted',
  'profile',
  now() - ((u % 180) || ' days')::interval,
  now() - ((u % 180) || ' days')::interval
FROM generate_series(1, 100000) u
CROSS JOIN generate_series(1, 75) k
ON CONFLICT DO NOTHING;

-- ~1% blocked pairs (75k rows, offset +99 so disjoint from accepted connections)
INSERT INTO user_connections (id, requester_id, addressee_id, status, source, created_at, updated_at)
SELECT
  gen_random_uuid(),
  ('00000000-0000-4000-8000-' || lpad(to_hex(u), 12, '0'))::uuid,
  ('00000000-0000-4000-8000-' || lpad(to_hex(((u + 99) % 100000) + 1), 12, '0'))::uuid,
  'blocked',
  'profile',
  now(),
  now()
FROM generate_series(1, 75000) u
ON CONFLICT DO NOTHING;

-- 1M posts: ~2% NDA-gated (gs % 50 = 0), institution-only (gs % 20 = 0), org-1 posts (gs % 1000 = 0)
INSERT INTO posts (
  id, account_type, account_id, author_id, post_type, status, audience,
  title, body, details, published_at, created_at, updated_at, version
)
SELECT
  ('30000000-0000-4000-8000-' || lpad(to_hex(gs), 12, '0'))::uuid,
  CASE
    WHEN gs % 1000 = 0 THEN 'organization'
    WHEN gs % 20 = 0 THEN 'institution'
    ELSE 'individual'
  END,
  CASE
    WHEN gs % 1000 = 0 THEN '10000000-0000-4000-8000-000000000001'::uuid
    WHEN gs % 20 = 0 THEN ('20000000-0000-4000-8000-' || lpad(to_hex(((gs - 1) % 5000) + 1), 12, '0'))::uuid
    ELSE ('00000000-0000-4000-8000-' || lpad(to_hex(((gs - 1) % 100000) + 1), 12, '0'))::uuid
  END,
  ('00000000-0000-4000-8000-' || lpad(to_hex(((gs - 1) % 100000) + 1), 12, '0'))::uuid,
  'hackathon',
  'published',
  CASE WHEN gs % 20 = 0 AND gs % 1000 <> 0 THEN 'institution' ELSE 'public' END,
  CASE
    WHEN gs % 10 = 1 THEN 'José benchmark post ' || gs::text
    WHEN gs % 10 = 2 THEN 'Builder benchmark post ' || gs::text
    ELSE 'Benchmark post ' || gs::text
  END,
  CASE
    WHEN gs % 10 = 1 THEN 'José is building search indexing number ' || gs::text || ' for discovery.'
    WHEN gs % 10 = 2 THEN 'Building resilient search discovery number ' || gs::text || ' in PostgreSQL.'
    ELSE 'This is benchmark content number ' || gs::text || ' about search indexing and discovery.'
  END,
  CASE
    WHEN gs % 50 = 0 THEN '{"ip":"patent_pending","patentStatus":"pending"}'::jsonb
    ELSE '{}'::jsonb
  END,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval,
  now() - ((gs % 365) || ' days')::interval,
  1
FROM generate_series(1, 1000000) gs
ON CONFLICT DO NOTHING;

-- Approved and pending NDA agreements on NDA-gated posts (gs = 50, 100, ..., 250000)
INSERT INTO nda_agreements (id, post_id, owner_account_type, owner_account_id, signer_id, signature, status, decided_at)
SELECT
  gen_random_uuid(),
  ('30000000-0000-4000-8000-' || lpad(to_hex(gs * 50), 12, '0'))::uuid,
  'individual',
  ('00000000-0000-4000-8000-' || lpad(to_hex((((gs * 50) - 1) % 100000) + 1), 12, '0'))::uuid,
  CASE
    WHEN gs <= 100 THEN '00000000-0000-4000-8000-000000000001'::uuid
    ELSE ('00000000-0000-4000-8000-' || lpad(to_hex(((gs + 5) % 100000) + 1), 12, '0'))::uuid
  END,
  'Benchmark Signer',
  CASE WHEN gs % 2 = 0 THEN 'approved' ELSE 'pending' END,
  CASE WHEN gs % 2 = 0 THEN now() ELSE NULL END
FROM generate_series(1, 5000) gs
ON CONFLICT DO NOTHING;

ANALYZE organizations;
ANALYZE institutions;
ANALYZE users;
ANALYZE org_members;
ANALYZE user_education;
ANALYZE user_employment;
ANALYZE user_connections;
ANALYZE posts;
ANALYZE nda_agreements;
COMMIT;
