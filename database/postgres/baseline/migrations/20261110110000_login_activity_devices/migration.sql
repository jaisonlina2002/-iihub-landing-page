-- Sprint 6: Login Activity (M2-6-12A-E). The devices a person has signed in
-- from, so they can see where they are signed in and end a session.
--
-- Privacy (docs/legal/india-privacy-baseline.md, "Rules for every feature"):
--   * Only the SHA-256 of the device secret is stored, so the cookie cannot be
--     replayed even if this table leaks.
--   * The label is browser + OS FAMILY only ("Chrome on Windows"), never a
--     version: no fingerprinting, no behavioural profile.
--   * masked_ip is ALREADY masked at write time - IPv4 to /24, IPv6 to /48.
--     The full IP stays in audit_log where it already lives for security work;
--     it is never copied here and never sent to a browser.
--   * Retention: 180 days after the device was last seen, then a sweep deletes
--     it. account deletion also removes the rows (see
--     AccountDeletionService, which deletes them explicitly inside its
--     transaction as well as relying on the FK).

CREATE TABLE IF NOT EXISTS user_devices (
  device_id   UUID        PRIMARY KEY,
  user_id     UUID        NOT NULL,
  -- SHA-256 of the random secret in the device cookie. Never the secret itself.
  device_hash VARCHAR(64) NOT NULL,
  -- "Chrome on Windows" - browser and OS family, no version.
  label       VARCHAR(80) NOT NULL,
  -- Already masked: IPv4 203.0.113.x (a /24), IPv6 a /48.
  masked_ip   VARCHAR(45),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Drives the 180-day retention sweep.
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "user_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One row per (person, device): the same browser is one device, and a device
-- cookie replayed for another account is a different row.
CREATE UNIQUE INDEX IF NOT EXISTS "user_devices_user_id_device_hash_key"
  ON user_devices (user_id, device_hash);

-- "Where am I signed in" reads one person's devices, newest first.
CREATE INDEX IF NOT EXISTS "user_devices_user_id_last_seen_at_idx"
  ON user_devices (user_id, last_seen_at DESC);

-- Retention sweep: find devices not seen for 180 days.
CREATE INDEX IF NOT EXISTS "user_devices_last_seen_at_idx"
  ON user_devices (last_seen_at);

-- The recent-sign-ins list is read as
--   WHERE actor_id = ? AND action IN ('login','login_failed','login_otp_issued')
--   ORDER BY timestamp DESC
-- and that query had no index to use.
--
-- Migration 20261102130000 created exactly this index, named
-- "audit_log_actor_idx". Migration 20261106185523 then dropped it, along with
-- every other index the schema did not declare, so the read seq-scanned
-- again. This re-creates it under the SAME name - there is one actor index,
-- not two - and schema.prisma now declares it, so it is not dropped again.
CREATE INDEX IF NOT EXISTS "audit_log_actor_idx"
  ON audit_log (actor_id, timestamp DESC);
