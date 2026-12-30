const helmet = require('helmet');

function configureTrustProxy(app) {
  const raw = process.env.TRUST_PROXY_HOPS || '0';
  const parsedProxyHops = Number.parseInt(raw, 10);
  // Explicit hop integer only; never enable boolean true so X-Forwarded-For spoofing cannot bypass rate limits
  const setting = Number.isInteger(parsedProxyHops) && parsedProxyHops > 0 ? parsedProxyHops : false;
  app.set('trust proxy', setting);
  return setting;
}

function buildHelmetMiddleware(allowedOrigins = []) {
  const cleanOrigins = allowedOrigins.filter(o => o && o !== '*');
  const cspConnectSources = Array.from(new Set([
    "'self'",
    "https://nominatim.openstreetmap.org",
    "https://api.open-meteo.com",
    ...cleanOrigins
  ]));

  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        imgSrc: [
          "'self'",
          "data:",
          "blob:",
          "https://*.tile.openstreetmap.org",
          "https://server.arcgisonline.com",
          "https://raw.githubusercontent.com",
          "https://cdnjs.cloudflare.com",
          "https://unpkg.com",
          "https://images.unsplash.com",
          ...cleanOrigins
        ],
        connectSrc: cspConnectSources,
        fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
      }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" }
  });
}

module.exports = { configureTrustProxy, buildHelmetMiddleware };
