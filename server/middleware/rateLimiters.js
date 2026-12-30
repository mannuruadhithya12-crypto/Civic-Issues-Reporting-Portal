const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const buildRateLimitMessage = (msg) => ({
  error: 'RATE_LIMIT_EXCEEDED',
  message: msg
});

const toPositiveInt = (val, fallback) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : fallback;
};

/**
 * Resolves client key strictly from Express-verified req.ip normalized via ipKeyGenerator (IPv6-safe).
 * When Express `trust proxy` is disabled (default false) or set to exact numeric hop count,
 * arbitrary client-supplied X-Forwarded-For headers cannot spoof req.ip or bypass limits.
 */
const safeIpKeyGenerator = (req) => {
  const rawIp = req.ip || req.socket?.remoteAddress || '0.0.0.0';
  return ipKeyGenerator(rawIp);
};

const createAuthLimiter = ({ windowMs, limitEnvVar, defaultLimit, message }) =>
  rateLimit({
    windowMs,
    limit: () => toPositiveInt(process.env[limitEnvVar], defaultLimit),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: safeIpKeyGenerator,
    validate: {
      trustProxy: true,
      xForwardedForHeader: true,
      ip: false
    },
    handler: (req, res) => {
      res.status(429).json(buildRateLimitMessage(message));
    }
  });

const authBaselineLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limitEnvVar: 'AUTH_GLOBAL_MAX',
  defaultLimit: 100,
  message: 'Too many authentication requests from this address. Please try again later.'
});

const loginLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limitEnvVar: 'AUTH_LOGIN_MAX',
  defaultLimit: 20,
  message: 'Too many login attempts. Please wait 15 minutes before trying again.'
});

const registerLimiter = createAuthLimiter({
  windowMs: 60 * 60 * 1000,
  limitEnvVar: 'AUTH_REGISTER_MAX',
  defaultLimit: 10,
  message: 'Too many registration attempts from this address. Please try again later.'
});

const recoveryLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limitEnvVar: 'AUTH_RECOVERY_MAX',
  defaultLimit: 5,
  message: 'Too many password recovery attempts. Please wait 15 minutes before retrying.'
});

module.exports = {
  authBaselineLimiter,
  loginLimiter,
  registerLimiter,
  recoveryLimiter,
  safeIpKeyGenerator
};
