-- ACTIVE -> LOCKED, exactly once per question.
-- KEYS[1] room:{code}:state            KEYS[2] room:{code}:q:{idx}:key
-- KEYS[3] room:{code}:q:{idx}:lock_exec KEYS[4] room:{code}:q:{idx}:counts
-- ARGV[1] qIndex
-- Returns { status, lockResultJson }
--   LOCKED     this call locked the round: broadcast it
--   UNSENT     locked earlier, but nobody confirmed the broadcast (the locker may have crashed)
--   STALE      another question or phase, or already locked and broadcast
local state = redis.call('HMGET', KEYS[1], 'phase', 'qIndex', 'lastLock')
if state[2] ~= ARGV[1] then
  return { 'STALE', '' }
end
if state[1] == 'LOCKED' and redis.call('GET', KEYS[3]) ~= 'sent' then
  return { 'UNSENT', state[3] }
end
if state[1] ~= 'ACTIVE' or not redis.call('SET', KEYS[3], '1', 'NX', 'EX', 300) then
  return { 'STALE', '' }
end

local counts = redis.call('HMGET', KEYS[4], 'A', 'B', 'C', 'D', 'total')
for i = 1, 5 do
  counts[i] = tonumber(counts[i] or 0)
end
local result = cjson.encode({
  qIndex = tonumber(ARGV[1]),
  correctOptionId = redis.call('HGET', KEYS[2], 'correctOption'),
  optionCounts = { A = counts[1], B = counts[2], C = counts[3], D = counts[4] },
  totalAnswered = counts[5],
})
redis.call('HSET', KEYS[1], 'phase', 'LOCKED', 'lastLock', result)
return { 'LOCKED', result }
