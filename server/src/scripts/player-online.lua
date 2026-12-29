-- Adds a player, or marks a returning one online, under their newest socket.
-- KEYS[1] state  KEYS[2] players  KEYS[3] online  KEYS[4] leaderboard
-- ARGV[1] userId  ARGV[2] socketId  ARGV[3] displayName  ARGV[4] roomTtlSec
-- ARGV[5] '1' if a new player may be added
if redis.call('EXISTS', KEYS[1]) == 0 then
  return 0
end
local json = redis.call('HGET', KEYS[2], ARGV[1])
if not json and ARGV[5] ~= '1' then
  return 0
end
local player = json and cjson.decode(json) or { displayName = ARGV[3], correctCount = 0 }
player.connected = true
player.socketId = ARGV[2]
redis.call('HSET', KEYS[2], ARGV[1], cjson.encode(player))
redis.call('SADD', KEYS[3], ARGV[1])
redis.call('ZADD', KEYS[4], 'NX', 0, ARGV[1])
for i = 2, 4 do
  redis.call('EXPIRE', KEYS[i], ARGV[4])
end
return 1
