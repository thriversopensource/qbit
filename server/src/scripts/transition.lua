-- Moves the room to a phase only from one of the allowed phases.
-- KEYS[1] room:{code}:state
-- ARGV[1] target phase  ARGV[2] nowMs  ARGV[3..] allowed current phases
local phase = redis.call('HGET', KEYS[1], 'phase')
for i = 3, #ARGV do
  if phase == ARGV[i] then
    redis.call('HSET', KEYS[1], 'phase', ARGV[1])
    if ARGV[1] == 'FINISHED' then
      redis.call('HSET', KEYS[1], 'finishedAt', ARGV[2])
    end
    return 1
  end
end
return 0
