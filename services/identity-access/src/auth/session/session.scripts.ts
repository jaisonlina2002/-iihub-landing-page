/**
 * Lua scripts for the session hash. Each runs atomically inside Redis, which
 * is what makes "single-use refresh token" and "max 3 sessions" hold under
 * concurrent requests - a read-then-write from Node could be interleaved.
 *
 * KEYS[1] is always session:<userId>. Every field is a session id whose value
 * is JSON: { refreshHash, createdAt, lastSeenAt, expiresAt } (epoch ms).
 * `now` is passed in rather than read from Redis TIME so the app's clock is
 * the single source of truth (and tests can move it).
 */

const IS_ALIVE = `
local function alive(s, now, idleMs)
  return (now - s.lastSeenAt) < idleMs and now < s.expiresAt
end
`;

/**
 * ARGV: now, idleMs, maxSessions, sessionId, recordJson, keyTtlSeconds
 * Returns the ids evicted to make room (oldest first).
 */
export const CREATE_SESSION_SCRIPT = `${IS_ALIVE}
local now, idleMs, max = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local fields = redis.call('HGETALL', KEYS[1])
local live = {}
for i = 1, #fields, 2 do
  local s = cjson.decode(fields[i + 1])
  if alive(s, now, idleMs) then
    table.insert(live, { id = fields[i], createdAt = s.createdAt })
  else
    -- Dead sessions are pruned first so they never cost a live one its slot.
    redis.call('HDEL', KEYS[1], fields[i])
  end
end
table.sort(live, function(a, b) return a.createdAt < b.createdAt end)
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
 * Returns 1 and slides the idle window if the session is alive, else 0.
 */
export const TOUCH_SESSION_SCRIPT = `${IS_ALIVE}
local now, idleMs = tonumber(ARGV[1]), tonumber(ARGV[2])
local raw = redis.call('HGET', KEYS[1], ARGV[3])
if not raw then return 0 end
local s = cjson.decode(raw)
if not alive(s, now, idleMs) then
  redis.call('HDEL', KEYS[1], ARGV[3])
  return 0
end
s.lastSeenAt = now
redis.call('HSET', KEYS[1], ARGV[3], cjson.encode(s))
return 1
`;

/**
 * ARGV: now, idleMs, sessionId
 * Deletes the session only if it is dead; a live one is left untouched (no
 * idle-window slide). Returns 1 if a dead session was revoked, else 0.
 */
export const REAP_SESSION_SCRIPT = `${IS_ALIVE}
local raw = redis.call('HGET', KEYS[1], ARGV[3])
if not raw then return 0 end
if alive(cjson.decode(raw), tonumber(ARGV[1]), tonumber(ARGV[2])) then return 0 end
redis.call('HDEL', KEYS[1], ARGV[3])
return 1
`;

/**
 * ARGV: now, idleMs, sessionId, presentedRefreshHash, newRefreshHash
 * Returns 1 on rotation, 0 if the session is gone or dead, -1 on replay.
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
if not alive(s, now, idleMs) then
  redis.call('HDEL', KEYS[1], ARGV[3])
  return 0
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
