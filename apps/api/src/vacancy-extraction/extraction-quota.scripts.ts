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

/**
 * Returns one user attempt of a charged day. The application counter is never touched.
 *
 * KEYS: the user counter of the charged day, the refund marker of the charge.
 * ARGV: expiry of the marker (unix seconds), the same as the day's counters.
 * A marker that already exists means the charge was refunded before: nothing happens.
 * The counter is decremented only when it exists (an expired key is never recreated)
 * and never drops below zero.
 */
export const REFUND_SCRIPT = `
local marked = redis.call('SET', KEYS[2], '1', 'NX', 'EXAT', ARGV[1])
if not marked then
  return 0
end

if redis.call('EXISTS', KEYS[1]) == 1 then
  local count = redis.call('DECR', KEYS[1])
  if count < 0 then
    redis.call('SET', KEYS[1], 0, 'KEEPTTL')
  end
end
return 1
`;
