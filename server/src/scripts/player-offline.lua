-- Marks a player offline, unless a newer socket already replaced this one.
-- KEYS[1] players  KEYS[2] online
-- ARGV[1] userId  ARGV[2] socketId
local json = redis.call('HGET', KEYS[1], ARGV[1])
if not json then
  return 0
end
local player = cjson.decode(json)
if player.socketId ~= ARGV[2] then
  return 0
end
player.connected = false
redis.call('HSET', KEYS[1], ARGV[1], cjson.encode(player))
redis.call('SREM', KEYS[2], ARGV[1])
return 1
