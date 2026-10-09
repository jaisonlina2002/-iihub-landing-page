CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO users (user_id, full_name, email, auth_provider, password_hash, account_role,
                   verification_badge, account_state, email_verified, account_type, updated_at)
VALUES (gen_random_uuid(), 'Seed Dev User', 'seed@iihub.dev', 'email',
        crypt('Seed@12345', gen_salt('bf', 10)), 'student', false, 'active', true, 'individual', now())
ON CONFLICT (email) DO NOTHING;
