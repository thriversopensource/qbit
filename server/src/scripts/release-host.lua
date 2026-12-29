-- Clears the host socket, unless a newer one already replaced it.
-- KEYS[1] room:{code}:state  ARGV[1] socketId
if redis.call('HGET', KEYS[1], 'hostSocketId') ~= ARGV[1] then
  return 0
end
redis.call('HDEL', KEYS[1], 'hostSocketId')
return 1
