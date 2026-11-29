/**
 * Lua scripts for the session hash. Each runs atomically inside Redis, which
 * is what makes "single-use refresh token" and "max 3 sessions" hold under
 * concurrent requests - a read-then-write from Node could be interleaved.
 *
 * KEYS[1] is always session:<userId>. Every field is a session id whose value
 * is JSON: { refreshHash, createdAt, lastSeenAt, lastActiveAt, expiresAt }
 * (epoch ms). `now` is passed in rather than read from Redis TIME so the app's
 * clock is the single source of truth (and tests can move it).
 */

/**
 * The ONE liveness rule (M2-6-16A).
 *
 * A session is alive while it is inside the idle window AND before its
 * absolute cap. The idle window is measured against lastActiveAt - the last
 * REAL user action - and NOT against lastSeenAt. That is what makes a tab
 * that only polls (the bell's unread count, the socket heartbeat, a token
 * refresh) go idle after an hour instead of living forever.
 *
 * A session with no lastActiveAt yet - one created before this field existed
 * - falls back to lastSeenAt, so the upgrade does not sign anybody out.
 *
 * M2-6-16C: when a dead session is removed, the reason is returned so the
 * service can record it (2 = idle_timeout, 3 = absolute expiry). 0 = not
 * found, 1 = alive/success.
 */
const IS_ALIVE = `
local function alive(s, now, idleMs)
  local last = s.lastActiveAt or s.lastSeenAt
  local cap = s.idleTimeoutMs or idleMs
  return (now - last) < cap and now < s.expiresAt
end
local function endReason(s, now, idleMs)
  if now >= s.expiresAt then return 3 end
  return 2
end
`;

/**
 * ARGV: now, idleMs, maxSessions, sessionId, recordJson, keyTtlSeconds, deviceHash
 * Returns the ids evicted to make room (least recently used first).
 *
 * M2-6-16B: a browser that signs in again REPLACES its own session - the
 * deviceHash argument names the device, and any live session with the same
 * device is dropped before the count is taken. Otherwise signing in twice
 * from one browser would use two of the three slots and sign the person out
 * somewhere else.
 */
export const CREATE_SESSION_SCRIPT = `${IS_ALIVE}
local now, idleMs, max = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local deviceHash = ARGV[7]
local fields = redis.call('HGETALL', KEYS[1])
local live = {}
for i = 1, #fields, 2 do
  local s = cjson.decode(fields[i + 1])
  if alive(s, now, idleMs) then
    if deviceHash ~= '' and s.deviceHash == deviceHash then
      -- The same device: replace its own session rather than adding one.
      redis.call('HDEL', KEYS[1], fields[i])
    else
      -- M2-6-16B: least recently USED goes first. A session that was active a
      -- moment ago is worth more than one that was only created earlier.
      table.insert(live, { id = fields[i], createdAt = s.createdAt, lastActiveAt = s.lastActiveAt or s.lastSeenAt })
    end
  else
    -- Dead sessions are pruned first so they never cost a live one its slot.
    redis.call('HDEL', KEYS[1], fields[i])
  end
end
table.sort(live, function(a, b)
  if a.lastActiveAt ~= b.lastActiveAt then return a.lastActiveAt < b.lastActiveAt end
  return a.createdAt < b.createdAt
end)
local evicted = {}
while #live >= max do
  local oldest = table.remove(live, 1)
  redis.call('HDEL', KEYS[1], oldest.id)
  table.insert(evicted, oldest.id)
end
redis.call('HSET', KEYS[1], ARGV[4], ARGV[5])
-- The newest session always outlives the others, so its lifetime bounds the key.
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[6]))
return evicted
`;

/**
 * ARGV: now, idleMs, sessionId
 * Returns 1 and slides lastSeenAt if the session is alive, 0 if not found,
 * or 2/3 if removed because it ended (idle_timeout / absolute expiry).
 *
 * This is the "seen" touch: any authenticated request, including the
 * background ones. It does NOT move lastActiveAt, so it cannot keep an idle
 * session alive on its own (M2-6-16A). A session that is past the idle window
 * is refused AND deleted here, which is why a background poll on an abandoned
 * tab eventually answers 401.
 */
export const TOUCH_SESSION_SCRIPT = `${IS_ALIVE}
local now, idleMs = tonumber(ARGV[1]), tonumber(ARGV[2])
local raw = redis.call('HGET', KEYS[1], ARGV[3])
if not raw then return 0 end
local s = cjson.decode(raw)
if not alive(s, now, idleMs) then
  local reason = endReason(s, now, idleMs)
  redis.call('HDEL', KEYS[1], ARGV[3])
  return reason
end
s.lastSeenAt = now
redis.call('HSET', KEYS[1], ARGV[3], cjson.encode(s))
return 1
`;

/**
 * ARGV: now, idleMs, sessionId, minIntervalMs
 * Returns 1 when the session is alive (and its activity time is updated when
 * due), 0 if not found, or 2/3 if removed because it ended (idle_timeout /
 * absolute expiry).
 *
 * The idle window is measured against lastActiveAt, so a session whose owner
 * has not done anything for the whole window is refused - even though the
 * session was seen a moment ago. The once-a-minute floor keeps a burst of
 * clicks from writing to Redis on every keystroke (M2-6-16A).
 */
export const TOUCH_ACTIVITY_SCRIPT = `${IS_ALIVE}
local now, idleMs, minInterval = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local raw = redis.call('HGET', KEYS[1], ARGV[4])
if not raw then return 0 end
local s = cjson.decode(raw)
if not alive(s, now, idleMs) then
  local reason = endReason(s, now, idleMs)
  redis.call('HDEL', KEYS[1], ARGV[4])
  return reason
end
local last = s.lastActiveAt or s.lastSeenAt
if (now - last) < minInterval then
  -- Too soon to count as a new action, but the session is alive.
  return 1
end
s.lastActiveAt = now
s.lastSeenAt = now
redis.call('HSET', KEYS[1], ARGV[4], cjson.encode(s))
return 1
`;

/**
 * ARGV: now, idleMs, sessionId
 * Deletes the session only if it is dead; a live one is left untouched (no
 * idle-window slide). Returns 2/3 if a dead session was removed (idle_timeout
 * / absolute expiry), else 0.
 */
export const REAP_SESSION_SCRIPT = `${IS_ALIVE}
local raw = redis.call('HGET', KEYS[1], ARGV[3])
if not raw then return 0 end
local s = cjson.decode(raw)
if alive(s, tonumber(ARGV[1]), tonumber(ARGV[2])) then return 0 end
local reason = endReason(s, tonumber(ARGV[1]), tonumber(ARGV[2]))
redis.call('HDEL', KEYS[1], ARGV[3])
return reason
`;

/**
 * ARGV: now, idleMs, sessionId, presentedRefreshHash, newRefreshHash
 * Returns 1 on rotation, 0 if the session is gone, 2/3 if removed because it
 * ended (idle_timeout / absolute expiry), -1 on replay.
 *
 * A hash mismatch on a live session means an already-used refresh token was
 * presented: either the client retried or the token was stolen. The two are
 * indistinguishable, so the session is revoked (OAuth 2.0 Security BCP 4.14).
 */
export const ROTATE_REFRESH_SCRIPT = `${IS_ALIVE}
local now, idleMs = tonumber(ARGV[1]), tonumber(ARGV[2])
local raw = redis.call('HGET', KEYS[1], ARGV[3])
if not raw then return 0 end
local s = cjson.decode(raw)
-- M2-6-16A: a refresh is refused once the session is idle. Polling for a new
-- token must not be a way to keep an abandoned session alive.
if not alive(s, now, idleMs) then
  local reason = endReason(s, now, idleMs)
  redis.call('HDEL', KEYS[1], ARGV[3])
  return reason
end
if s.refreshHash ~= ARGV[4] then
  redis.call('HDEL', KEYS[1], ARGV[3])
  return -1
end
s.refreshHash = ARGV[5]
s.lastSeenAt = now
redis.call('HSET', KEYS[1], ARGV[3], cjson.encode(s))
return 1
`;
