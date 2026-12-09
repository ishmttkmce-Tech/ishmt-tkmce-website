/**
 * Serverless API Endpoint: /api/site-data
 * ISHMT RCT STUDENTS CHAPTER - TKMCE
 *
 * Provides centralized cloud persistence across all visitor devices (phones, tablets, PCs)
 * utilizing Vercel KV (Key-Value Redis) storage with Firebase ID Token verification.
 */

const crypto = require('node:crypto');

const FIREBASE_PROJECT_ID = 'ishmt-tkmce';
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_SEC = 60;
const DEFAULT_ALLOWED_ORIGIN = 'https://ishmt-tkmce-website.vercel.app';

// In-memory Google X.509 certificate cache & rate-limit fallback
let certCache = { certs: null, expiresAt: 0, fetchedAt: 0 };
const memoryRateLimits = new Map();

/**
 * Extract client IP from proxy headers.
 */
function getClientIp(req) {
  const realIp = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
  if (realIp) return realIp;
  const xff = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : '';
  if (xff) {
    const first = xff.split(',')[0].trim();
    if (first) return first;
  }
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Determine whether an Origin header is permitted by ALLOWED_ORIGINS.
 * Same-origin / non-browser requests without an Origin header are permitted.
 */
function isOriginAllowed(origin, req) {
  if (!origin) return true;
  if (typeof origin !== 'string') return false;

  const normalized = origin.trim().replace(/\/+$/, '');
  const reqHost = req && (req.headers['x-forwarded-host'] || req.headers.host);
  if (reqHost) {
    try {
      const originUrl = new URL(normalized);
      const allowedHost = String(reqHost).split(',')[0].trim();
      if (originUrl.protocol === 'https:' && originUrl.host === allowedHost) {
        return true;
      }
    } catch {}
  }

  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const allowlist = new Set([DEFAULT_ALLOWED_ORIGIN, ...envOrigins]);
  if (allowlist.has(normalized)) return true;

  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
  if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(normalized)) {
    return true;
  }

  return false;
}

/**
 * Apply strict CORS headers without wildcard credentials.
 */
function applyCors(req, res) {
  const origin = req.headers['origin'];
  const allowed = isOriginAllowed(origin, req);

  if (origin && allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  return allowed;
}

/**
 * Parse Cache-Control max-age directive in seconds.
 */
function parseMaxAgeSeconds(cacheControlHeader) {
  if (!cacheControlHeader || typeof cacheControlHeader !== 'string') return 3600;
  if (/no-store|no-cache/i.test(cacheControlHeader)) return 0;
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 3600;
}

/**
 * Fetch and cache Google's Firebase securetoken X.509 certificates.
 */
let certFetchPromise = null;
async function getFirebaseCerts(forceRefresh = false) {
  const nowMs = Date.now();
  if (!forceRefresh && certCache.certs && nowMs < certCache.expiresAt) {
    return certCache.certs;
  }
  if (certFetchPromise) return certFetchPromise;

  certFetchPromise = (async () => {
    const response = await fetch(FIREBASE_CERTS_URL, {
      method: 'GET',
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch Firebase X.509 certificates: HTTP ${response.status}`);
    }

    const certs = await response.json();
    if (!certs || typeof certs !== 'object' || Array.isArray(certs)) {
      throw new Error('Invalid Firebase X.509 certificate payload');
    }

    const maxAgeSec = parseMaxAgeSeconds(response.headers.get('cache-control'));
    certCache = {
      certs,
      fetchedAt: Date.now(),
      expiresAt: Date.now() + maxAgeSec * 1000
    };
    return certs;
  })();

  try {
    return await certFetchPromise;
  } finally {
    certFetchPromise = null;
  }
}

/**
 * Decode a Base64URL-encoded JWT segment into a parsed JSON object.
 */
function decodeJwtJson(segment) {
  if (!segment || typeof segment !== 'string') return null;
  const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(jsonStr);
}

/**
 * Cryptographically verify a Firebase ID Token using Node's built-in crypto module.
 */
async function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing ID token');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new Error('Malformed JWT structure');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header;
  let payload;
  try {
    header = decodeJwtJson(encodedHeader);
    payload = decodeJwtJson(encodedPayload);
  } catch {
    throw new Error('Malformed JWT encoding');
  }

  if (!header || typeof header !== 'object' || header.alg !== 'RS256') {
    throw new Error('Invalid JWT algorithm');
  }
  if (typeof header.kid !== 'string' || !header.kid.trim()) {
    throw new Error('Missing JWT kid');
  }

  let certs = await getFirebaseCerts(false);
  if (!Object.hasOwn(certs, header.kid)) {
    // Handle key rotation if cached certs are more than 60s old
    if (Date.now() - certCache.fetchedAt > 60000) {
      certs = await getFirebaseCerts(true);
    }
  }

  if (!Object.hasOwn(certs, header.kid) || typeof certs[header.kid] !== 'string') {
    throw new Error('Unknown JWT kid');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();

  const signatureValid = verifier.verify(certs[header.kid], Buffer.from(encodedSignature, 'base64url'));
  if (!signatureValid) {
    throw new Error('Invalid JWT signature');
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid JWT payload');
  }

  const now = Math.floor(Date.now() / 1000);

  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Invalid JWT audience');
  }
  if (payload.iss !== FIREBASE_ISSUER) {
    throw new Error('Invalid JWT issuer');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid JWT subject');
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= now) {
    throw new Error('JWT expired');
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > now + 300) {
    throw new Error('JWT issued in the future');
  }
  if (
    typeof payload.auth_time !== 'number' ||
    !Number.isFinite(payload.auth_time) ||
    payload.auth_time > now + 300
  ) {
    throw new Error('JWT auth_time invalid');
  }
  if (payload.email_verified !== true) {
    throw new Error('Email not verified');
  }

  return payload;
}

/**
 * Verify admin authorization via custom claim or ADMIN_ALLOWED_EMAILS allowlist.
 */
function isAuthorizedAdmin(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.admin === true) return true;

  const allowedEmails = (process.env.ADMIN_ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (allowedEmails.length === 0) return false;
  const userEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  return Boolean(userEmail && allowedEmails.includes(userEmail));
}

/**
 * In-memory fixed-window rate limiter fallback.
 */
function checkMemoryRateLimit(key, limit, windowSec) {
  const now = Date.now();
  if (memoryRateLimits.size > 1000) {
    for (const [k, entry] of memoryRateLimits.entries()) {
      if (entry.resetAt <= now) memoryRateLimits.delete(k);
    }
  }

  let entry = memoryRateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowSec * 1000 };
    memoryRateLimits.set(key, entry);
  }

  entry.count += 1;
  const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  return {
    allowed: entry.count <= limit,
    retryAfter
  };
}

/**
 * Rate limit via KV REST API when configured, falling back to in-memory Map.
 */
async function checkRateLimit(key, limit, windowSec, kvUrl, kvToken) {
  if (kvUrl && kvToken) {
    try {
      const pipeRes = await fetch(`${kvUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kvToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([
          ['INCR', key],
          ['EXPIRE', key, windowSec, 'NX'],
          ['TTL', key]
        ]),
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined
      });

      if (pipeRes.ok) {
        const results = await pipeRes.json();
        const count = Number(results?.[0]?.result);
        const ttl = Number(results?.[2]?.result);

        if (Number.isFinite(count)) {
          if (!Number.isFinite(ttl) || ttl < 0) {
            await fetch(`${kvUrl}/expire/${encodeURIComponent(key)}/${windowSec}`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${kvToken}` }
            }).catch(() => {});
          }

          return {
            allowed: count <= limit,
            retryAfter: Number.isFinite(ttl) && ttl > 0 ? ttl : windowSec
          };
        }
      }
    } catch (rlErr) {
      console.warn('[API/site-data] KV rate-limit fallback to memory:', rlErr.message);
    }
  }

  return checkMemoryRateLimit(key, limit, windowSec);
}

/**
 * Validate incoming blueprint structure.
 */
function isValidBlueprint(blueprint) {
  return Boolean(
    blueprint &&
      typeof blueprint === 'object' &&
      !Array.isArray(blueprint) &&
      blueprint.pages &&
      typeof blueprint.pages === 'object' &&
      !Array.isArray(blueprint.pages) &&
      Array.isArray(blueprint.navigation) &&
      blueprint.globalTheme &&
      typeof blueprint.globalTheme === 'object' &&
      !Array.isArray(blueprint.globalTheme)
  );
}

/**
 * Parse and size-check JSON request body (<= 2 MB).
 */
function parseAndValidateBodySize(req) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return { status: 413, error: 'Payload too large. Maximum allowed size is 2 MB.' };
  }

  if (req.body === undefined || req.body === null) {
    return { status: 400, error: 'Missing request body.' };
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload too large. Maximum allowed size is 2 MB.' };
    }
    try {
      const parsed = JSON.parse(req.body);
      return { body: parsed };
    } catch {
      return { status: 400, error: 'Invalid JSON payload.' };
    }
  }

  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload too large. Maximum allowed size is 2 MB.' };
    }
    try {
      const parsed = JSON.parse(req.body.toString('utf8'));
      return { body: parsed };
    } catch {
      return { status: 400, error: 'Invalid JSON payload.' };
    }
  }

  if (typeof req.body === 'object') {
    const serializedLen = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (serializedLen > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload too large. Maximum allowed size is 2 MB.' };
    }
    return { body: req.body };
  }

  return { status: 400, error: 'Invalid request body format.' };
}

async function handler(req, res) {
  const originAllowed = applyCors(req, res);

  if (!originAllowed) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Origin not allowed.'
    });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const isConfigured = Boolean(kvUrl && kvToken);

  // GET: Fetch latest global blueprint & event data
  if (req.method === 'GET') {
    if (!isConfigured) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        success: true,
        connected: false,
        hasData: false,
        data: null,
        message: 'Cloud storage is not configured.'
      });
    }

    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');

    try {
      const response = await fetch(`${kvUrl}/get/ishmt_master_blueprint`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${kvToken}`
        }
      });

      if (!response.ok) {
        throw new Error(`KV GET returned HTTP ${response.status}`);
      }

      const resultObj = await response.json();
      const rawData = resultObj.result;

      if (!rawData) {
        return res.status(200).json({
          success: true,
          connected: true,
          hasData: false,
          data: null,
          message: 'No published blueprint data found.'
        });
      }

      let parsedData = rawData;
      if (typeof rawData === 'string') {
        try {
          parsedData = JSON.parse(rawData);
        } catch {
          parsedData = rawData;
        }
      }

      return res.status(200).json({
        success: true,
        connected: true,
        hasData: true,
        data: parsedData
      });
    } catch (err) {
      console.error('[API/site-data] GET error:', err);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({
        success: false,
        connected: false,
        error: 'Unable to retrieve site data right now.'
      });
    }
  }

  // POST: Admin publishes update to Vercel Cloud Database
  if (req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store');

    // 1. Pre-auth Per-IP Rate Limiting (protects JWT/cert verification against unauthenticated floods)
    const clientIp = getClientIp(req);
    const rateResult = await checkRateLimit(`rl:sitedata:${clientIp}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_SEC, kvUrl, kvToken);
    if (!rateResult.allowed) {
      res.setHeader('Retry-After', String(rateResult.retryAfter));
      return res.status(429).json({
        success: false,
        connected: isConfigured,
        error: 'Too many requests. Please wait before publishing again.'
      });
    }

    // 2. Strict Bearer Token Authentication
    const rawAuth = req.headers['authorization'];
    const match = typeof rawAuth === 'string' ? rawAuth.match(/^Bearer\s+(\S+)$/i) : null;
    if (!match) {
      return res.status(401).json({
        success: false,
        connected: isConfigured,
        error: 'Unauthorized: Valid Bearer token required.'
      });
    }

    let tokenPayload;
    try {
      tokenPayload = await verifyFirebaseIdToken(match[1]);
    } catch (authErr) {
      console.warn('[API/site-data] Token verification failed:', authErr.message);
      return res.status(401).json({
        success: false,
        connected: isConfigured,
        error: 'Unauthorized: Invalid or expired authentication token.'
      });
    }

    // 3. Admin Authorization Check
    if (!isAuthorizedAdmin(tokenPayload)) {
      return res.status(403).json({
        success: false,
        connected: isConfigured,
        error: 'Forbidden: Admin authorization required.'
      });
    }

    if (!isConfigured) {
      return res.status(503).json({
        success: false,
        connected: false,
        error: 'Cloud storage service is not configured.'
      });
    }

    // 4. Body Size & Blueprint Schema Validation
    const parsedBody = parseAndValidateBodySize(req);
    if (parsedBody.error) {
      return res.status(parsedBody.status).json({
        success: false,
        connected: true,
        error: parsedBody.error
      });
    }

    const { blueprint, timestamp } = parsedBody.body || {};
    if (!isValidBlueprint(blueprint)) {
      return res.status(400).json({
        success: false,
        connected: true,
        error: 'Invalid blueprint payload structure.'
      });
    }

    try {
      const payloadString = JSON.stringify(blueprint);

      const saveResponse = await fetch(`${kvUrl}/set/ishmt_master_blueprint`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kvToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payloadString)
      });

      if (!saveResponse.ok) {
        throw new Error(`KV SET returned HTTP ${saveResponse.status}`);
      }

      return res.status(200).json({
        success: true,
        connected: true,
        updatedAt: typeof timestamp === 'string' && timestamp ? timestamp : new Date().toISOString(),
        message: 'Blueprint synced live across all visitor devices.'
      });
    } catch (err) {
      console.error('[API/site-data] POST error:', err);
      return res.status(500).json({
        success: false,
        connected: true,
        error: 'Unable to save site data right now.'
      });
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(405).json({ success: false, error: 'Method Not Allowed' });
}

handler._internal = {
  verifyFirebaseIdToken,
  isAuthorizedAdmin,
  isValidBlueprint,
  isOriginAllowed,
  resetCaches: () => {
    certCache = { certs: null, expiresAt: 0, fetchedAt: 0 };
    memoryRateLimits.clear();
  }
};

module.exports = handler;
