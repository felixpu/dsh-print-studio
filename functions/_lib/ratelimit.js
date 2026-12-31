// 登录失败限流：15 分钟滑动窗口，同一 username 失败 >=5 或同一 IP 失败 >=20 即拒绝。
// 被拒绝的请求不写入 login_attempts，避免锁定期被无限延长。

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_WINDOW_SECONDS = LOGIN_WINDOW_MS / 1000;
export const MAX_FAILURES_PER_USERNAME = 5;
export const MAX_FAILURES_PER_IP = 20;

function retryMsUntilOldestExpires(oldest, now) {
  const numeric = Number(oldest);
  if (!Number.isFinite(numeric) || numeric <= 0) return LOGIN_WINDOW_MS;
  return Math.max(0, numeric + LOGIN_WINDOW_MS - now);
}

// 根据 username 与 IP 两个维度的失败计数判断是否限流；命中时返回 retryAfter（秒）与 scope。
// @returns {{ limited: false } | { limited: true, retryAfter: number, scope: string }}
export function evaluateRateLimit({ usernameCount, usernameOldest, ipCount, ipOldest, now }) {
  const userHit = Number(usernameCount) >= MAX_FAILURES_PER_USERNAME;
  const ipHit = Number(ipCount) >= MAX_FAILURES_PER_IP;
  if (!userHit && !ipHit) return { limited: false };

  const scopes = [];
  let retryMs = 0;
  if (userHit) {
    scopes.push('username');
    retryMs = Math.max(retryMs, retryMsUntilOldestExpires(usernameOldest, now));
  }
  if (ipHit) {
    scopes.push('ip');
    retryMs = Math.max(retryMs, retryMsUntilOldestExpires(ipOldest, now));
  }
  const retryAfter = Math.max(1, Math.ceil(retryMs / 1000));
  return { limited: true, retryAfter, scope: scopes.join('+') };
}
