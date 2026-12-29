-- KEYS[1] counter, ARGV[1] window in seconds.
-- Counting and expiry are one step, so a crash cannot leave a counter that never resets.
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return hits
