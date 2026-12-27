/**
 * Environment Variable Validation Module
 * Enforces production readiness and validates required configuration at server startup.
 */

const INSECURE_JWT_SECRETS = new Set([
  'SECRET123',
  'your_jwt_secret',
  'secret',
  'test_secret_key',
  'replace_with_a_secure_random_32_character_secret_key_here',
  'changeme',
  'jwt_secret'
]);

function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < 32 || INSECURE_JWT_SECRETS.has(secret)) {
      throw new Error('FATAL: Secure JWT_SECRET (>= 32 high-entropy characters) is required in production.');
    }
    return secret;
  }
  return secret || 'dev_local_ephemeral_jwt_secret_fallback_32_chars';
}

function validateEnv() {
  const errors = [];
  const warnings = [];

  const env = process.env.NODE_ENV || 'development';

  // 1. JWT_SECRET strict validation
  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  if (!jwtSecret) {
    errors.push('JWT_SECRET is missing. Authentication cannot function securely without a secret key.');
  } else if (env === 'production') {
    if (INSECURE_JWT_SECRETS.has(jwtSecret)) {
      errors.push('JWT_SECRET uses an insecure default development secret in production.');
    }
    if (jwtSecret.length < 32) {
      errors.push('JWT_SECRET must be at least 32 characters long in production.');
    }
  } else if (jwtSecret.length < 32) {
    warnings.push('JWT_SECRET is shorter than 32 characters. Use a 256-bit randomly generated key.');
  }

  // 1b. Reverse proxy configuration validation (must never use boolean 'true')
  if (process.env.TRUST_PROXY_HOPS !== undefined) {
    const rawHops = process.env.TRUST_PROXY_HOPS.trim();
    if (rawHops === 'true' || !/^\d+$/.test(rawHops) || Number(rawHops) > 5) {
      errors.push(`TRUST_PROXY_HOPS ("${rawHops}") must be an integer between 0 and 5 (never boolean "true").`);
    }
  }

  // 2. MONGO_URI & Production Fail-Fast Guarantees
  if (env === 'production') {
    if (!process.env.MONGO_URI) {
      errors.push('MONGO_URI is required for production deployments.');
    }
    if (process.env.FORCE_MEMORY_DB === 'true') {
      errors.push('FORCE_MEMORY_DB=true is strictly prohibited in production.');
    }
    if (process.env.ALLOW_MEMORY_DB_FALLBACK === 'true') {
      errors.push('ALLOW_MEMORY_DB_FALLBACK=true is strictly prohibited in production; fail-fast must remain enabled.');
    }
    if (process.env.SEED_DEMO_DATA === 'true') {
      errors.push('SEED_DEMO_DATA=true is prohibited in production to prevent demo data contamination.');
    }
  }

  // 3. PORT
  const port = process.env.PORT || 5000;
  const portNum = Number(port);
  if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
    errors.push(`Invalid PORT configuration: "${port}". Must be an integer between 1 and 65535.`);
  }

  // 4. ENABLE_DEMO_MODE
  if (process.env.ENABLE_DEMO_MODE && !['true', 'false'].includes(process.env.ENABLE_DEMO_MODE)) {
    warnings.push(`ENABLE_DEMO_MODE should be explicitly 'true' or 'false' (received '${process.env.ENABLE_DEMO_MODE}').`);
  }

  // 5. CORS_ORIGIN validation (wildcard * strictly forbidden in production)
  if (env === 'production') {
    if (!process.env.CORS_ORIGIN) {
      warnings.push('CORS_ORIGIN is not specified in production; cross-origin browser requests will fail closed unless explicitly configured.');
    } else {
      const origins = process.env.CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean);
      if (origins.includes('*')) {
        errors.push('CORS_ORIGIN wildcard "*" is strictly forbidden in production for authenticated requests.');
      }
      for (const origin of origins) {
        try {
          const u = new URL(origin);
          if (!['http:', 'https:'].includes(u.protocol)) {
            errors.push(`Invalid CORS_ORIGIN protocol "${origin}": must use http: or https:.`);
          }
        } catch {
          errors.push(`Invalid CORS_ORIGIN URL "${origin}".`);
        }
      }
    }
  }

  // 5b. Internal ML Inference Service configuration validation
  if (process.env.ML_INFERENCE_URL) {
    try {
      const mlUrl = new URL(process.env.ML_INFERENCE_URL.trim());
      if (!['http:', 'https:'].includes(mlUrl.protocol)) {
        errors.push(`ML_INFERENCE_URL ("${process.env.ML_INFERENCE_URL}") must use http: or https:.`);
      }
    } catch {
      errors.push(`Invalid ML_INFERENCE_URL ("${process.env.ML_INFERENCE_URL}").`);
    }
  }
  if (process.env.ML_INFERENCE_PORT !== undefined && process.env.ML_INFERENCE_PORT !== '') {
    const mlPort = Number(process.env.ML_INFERENCE_PORT);
    if (!Number.isInteger(mlPort) || mlPort < 1 || mlPort > 65535) {
      errors.push(`Invalid ML_INFERENCE_PORT ("${process.env.ML_INFERENCE_PORT}"): must be an integer 1..65535.`);
    }
  }
  const mlSecret = (process.env.INTERNAL_ML_SECRET || process.env.ML_INTERNAL_TOKEN || '').trim();
  if (mlSecret) {
    if (env === 'production' && (mlSecret === 'civicconnect-local-ml-internal-dev-token' || mlSecret.length < 16)) {
      errors.push('INTERNAL_ML_SECRET / ML_INTERNAL_TOKEN uses a weak or default dev value in production (min 16 chars).');
    }
  } else if (env === 'production') {
    warnings.push('INTERNAL_ML_SECRET is not set in production; private ML inference calls will fail closed.');
  }

  // 6. GEMINI CONFIGURATION
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY || process.env.AI_API_KEY);
  if (process.env.GEMINI_ENABLED && !['true', 'false'].includes(process.env.GEMINI_ENABLED)) {
    warnings.push(`GEMINI_ENABLED should be explicitly 'true' or 'false' (received '${process.env.GEMINI_ENABLED}').`);
  }
  if (process.env.GEMINI_ENABLED === 'true' && !hasGeminiKey) {
    warnings.push('GEMINI_ENABLED is "true" but GEMINI_API_KEY is not configured. Gemini features will remain gracefully disabled.');
  }

  if (process.env.GEMINI_TIMEOUT_MS) {
    const t = Number(process.env.GEMINI_TIMEOUT_MS);
    if (isNaN(t) || t < 500 || t > 120000) {
      warnings.push(`GEMINI_TIMEOUT_MS ("${process.env.GEMINI_TIMEOUT_MS}") should be an integer between 500 and 120000 ms.`);
    }
  }

  if (process.env.GEMINI_MAX_RETRIES) {
    const r = Number(process.env.GEMINI_MAX_RETRIES);
    if (isNaN(r) || r < 0 || r > 10) {
      warnings.push(`GEMINI_MAX_RETRIES ("${process.env.GEMINI_MAX_RETRIES}") should be an integer between 0 and 10.`);
    }
  }

  if (process.env.GEMINI_MAX_OUTPUT_TOKENS) {
    const o = Number(process.env.GEMINI_MAX_OUTPUT_TOKENS);
    if (isNaN(o) || o < 128 || o > 16384) {
      warnings.push(`GEMINI_MAX_OUTPUT_TOKENS ("${process.env.GEMINI_MAX_OUTPUT_TOKENS}") should be an integer between 128 and 16384.`);
    }
  }

  if (process.env.GEMINI_MODEL !== undefined && process.env.GEMINI_MODEL.trim() === '') {
    warnings.push('GEMINI_MODEL is set but contains empty whitespace.');
  }

  if (errors.length > 0) {
    console.error('❌ Environment validation failed:');
    errors.forEach(e => console.error(`   - ${e}`));
    if (env === 'production') {
      throw new Error(`Environment validation failed with ${errors.length} error(s).`);
    }
  }

  if (warnings.length > 0) {
    console.warn('⚠️ Environment validation warnings:');
    warnings.forEach(w => console.warn(`   - ${w}`));
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    environment: env,
    port: portNum
  };
}

module.exports = { validateEnv, getJwtSecret, INSECURE_JWT_SECRETS };
