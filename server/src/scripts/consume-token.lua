-- KEYS[1] token key, ARGV[1] hash of the presented token.
-- Works once: a wrong token leaves the real one in place.
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
