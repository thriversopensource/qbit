-- LOBBY | LEADERBOARD -> ACTIVE, only for the question that comes next.
-- KEYS[1] room:{code}:state
-- ARGV[1] qIndex  ARGV[2] nowMs  ARGV[3] timeLimitMs
local state = redis.call('HMGET', KEYS[1], 'phase', 'qIndex', 'totalQuestions')
local idx = tonumber(ARGV[1])
if state[1] ~= 'LOBBY' and state[1] ~= 'LEADERBOARD' then
  return 0
end
if tonumber(state[2]) + 1 ~= idx or idx >= tonumber(state[3]) then
  return 0
end
redis.call('HSET', KEYS[1], 'phase', 'ACTIVE', 'qIndex', idx,
  'startedAt', ARGV[2], 'endsAt', string.format('%.0f', tonumber(ARGV[2]) + tonumber(ARGV[3])))
redis.call('HDEL', KEYS[1], 'lastLock', 'lastBoard')
redis.call('HSETNX', KEYS[1], 'matchStartedAt', ARGV[2])
return 1
