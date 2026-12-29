-- Scores one submission atomically: no lock transition can interleave with it.
-- KEYS[1] room:{code}:state            KEYS[2] room:{code}:q:{idx}:key
-- KEYS[3] room:{code}:q:{idx}:lock:{userId}
-- KEYS[4] room:{code}:leaderboard      KEYS[5] room:{code}:q:{idx}:counts
-- KEYS[6] room:{code}:players
-- ARGV[1] userId  ARGV[2] qIndex  ARGV[3] optionId  ARGV[4] serverNowMs
-- ARGV[5] graceMs ARGV[6] roomTtlSec
-- Returns { ok, status, earned, totalAnswered }
local state = redis.call('HMGET', KEYS[1], 'phase', 'qIndex', 'startedAt', 'endsAt')
local startedAt, endsAt, now = tonumber(state[3]), tonumber(state[4]), tonumber(ARGV[4])

if state[1] ~= 'ACTIVE' or state[2] ~= ARGV[2] or now > endsAt + tonumber(ARGV[5]) then
  return { 0, 'ROUND_CLOSED', 0, 0 }
end

local playerJson = redis.call('HGET', KEYS[6], ARGV[1])
if not playerJson then
  return { 0, 'NOT_JOINED', 0, 0 }
end

if not redis.call('SET', KEYS[3], ARGV[3], 'NX', 'EX', 1800) then
  return { 0, 'ALREADY_ANSWERED', 0, 0 }
end

redis.call('HINCRBY', KEYS[5], ARGV[3], 1)
local totalAnswered = redis.call('HINCRBY', KEYS[5], 'total', 1)
if totalAnswered == 1 then
  redis.call('EXPIRE', KEYS[5], ARGV[6])
end

local question = redis.call('HMGET', KEYS[2], 'correctOption', 'basePoints')
local player = cjson.decode(playerJson)
local earned = 0
if ARGV[3] == question[1] then
  local basePoints = tonumber(question[2])
  local remaining = math.max(0, endsAt - now)
  local duration = math.max(1, endsAt - startedAt)
  earned = basePoints + math.floor(basePoints * (remaining / duration))
  redis.call('ZINCRBY', KEYS[4], earned, ARGV[1])
  player.correctCount = player.correctCount + 1
end

-- Kept with the player so room:sync_state restores the answer without a second round trip.
player.last = { qIndex = tonumber(ARGV[2]), optionId = ARGV[3], earned = earned }
redis.call('HSET', KEYS[6], ARGV[1], cjson.encode(player))

return { 1, 'ACCEPTED', earned, totalAnswered }
