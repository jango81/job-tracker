import { ExtractionQuotaChargeOutcome } from './enums/extraction-quota-charge-outcome.enum.js';

/**
 * Outcome of each reply code of `CHARGE_SCRIPT`: the code is the index into this list.
 * The codes are part of the script, so the order must not change.
 */
export const CHARGE_REPLY_OUTCOMES: readonly ExtractionQuotaChargeOutcome[] = [
  ExtractionQuotaChargeOutcome.CHARGED,
  ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED,
  ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED,
];

/**
 * Checks both daily limits and increments both counters in one atomic step, or neither.
 *
 * KEYS: user counter, application counter.
 * ARGV: user limit, application limit, expiry of both keys (unix seconds).
 * Reply: `{ code, userCount, applicationCount }`, where `code` indexes `CHARGE_REPLY_OUTCOMES`.
 * When both limits are reached, the user limit is reported.
 */
export const CHARGE_SCRIPT = `
local userCount = tonumber(redis.call('GET', KEYS[1]) or '0')
local applicationCount = tonumber(redis.call('GET', KEYS[2]) or '0')

if userCount >= tonumber(ARGV[1]) then
  return {1, userCount, applicationCount}
end
if applicationCount >= tonumber(ARGV[2]) then
  return {2, userCount, applicationCount}
end

userCount = redis.call('INCR', KEYS[1])
applicationCount = redis.call('INCR', KEYS[2])
redis.call('EXPIREAT', KEYS[1], ARGV[3])
redis.call('EXPIREAT', KEYS[2], ARGV[3])
return {0, userCount, applicationCount}
`;

/** Reply of `REFUND_SCRIPT` when the attempt was returned. */
export const REFUND_REPLY_RETURNED = 1;

/**
 * Returns one user attempt of a charged day, at most the daily refund limit, and never the
 * application attempt. Atomic, in one script.
 *
 * KEYS: the user counter of the charged day, the refund marker of the charge, the refund
 * counter of the user and the charged day.
 * ARGV: expiry of the marker and of the refund counter (unix seconds, the same as the day's
 * counters), refund limit of the user per day.
 * Reply: `0` when this charge was refunded before (nothing counts), `2` when the day's refund
 * limit is used up (the attempt stays spent), `1` when the attempt was returned.
 * A marker that already exists is never refunded twice. The user counter is decremented only
 * when it exists (an expired key is never recreated) and never drops below zero.
 */
export const REFUND_SCRIPT = `
local marked = redis.call('SET', KEYS[2], '1', 'NX', 'EXAT', ARGV[1])
if not marked then
  return 0
end

local refunds = tonumber(redis.call('GET', KEYS[3]) or '0')
if refunds >= tonumber(ARGV[2]) then
  return 2
end
redis.call('INCR', KEYS[3])
redis.call('EXPIREAT', KEYS[3], ARGV[1])

if redis.call('EXISTS', KEYS[1]) == 1 then
  local count = redis.call('DECR', KEYS[1])
  if count < 0 then
    redis.call('SET', KEYS[1], 0, 'KEEPTTL')
  end
end
return 1
`;
