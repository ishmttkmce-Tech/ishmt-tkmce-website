/**
 * Serverless API Endpoint: /api/verify-member
 * ISHMT RCT STUDENTS CHAPTER - TKMCE
 *
 * Securely verifies an ISHMT Member ID against Firebase RTDB (/member_registry)
 * with fallback to the official 2026 48-member intake directory, without exposing
 * the full Member ID list to public client bundles.
 */

const FIREBASE_RTDB_URL = 'https://ishmt-tkmce-default-rtdb.asia-southeast1.firebasedatabase.app';
const DEFAULT_ALLOWED_ORIGIN = 'https://ishmt-tkmce-website.vercel.app';
const MAX_BODY_BYTES = 16 * 1024;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_SEC = 300; // 5 minutes
const memoryRateLimits = new Map();

// Official 2026 Intake Member Directory (48 active members)
const SEED_MEMBERS_2026 = {
  '26BME001': { memberId: '26BME001', name: 'Denny J Mangalathu', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME002': { memberId: '26BME002', name: 'Akash S S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME003': { memberId: '26BME003', name: 'Mohamed jalib P I', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME004': { memberId: '26BME004', name: 'PRANAV R', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S7', joinYear: 2026, status: 'Active' },
  '26BCH005': { memberId: '26BCH005', name: 'Nithin Sunil Mathews', programme: 'B.Tech', department: 'CHEMICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME006': { memberId: '26BME006', name: 'Samson V Philipose', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME007': { memberId: '26BME007', name: 'Adithyan M Rajesh', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME008': { memberId: '26BME008', name: 'Meenakshi D R', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME009': { memberId: '26BME009', name: 'Aravindkishore S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME010': { memberId: '26BME010', name: 'Amal Sebastian', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME011': { memberId: '26BME011', name: 'Ajay B', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26PME012': { memberId: '26PME012', name: 'Ajmi Midhlaj', programme: 'Ph.D.', department: 'MECHANICAL ENGINEERING', semester: 'Ph.D.', joinYear: 2026, status: 'Active' },
  '26BME013': { memberId: '26BME013', name: 'Abin Das Y', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME014': { memberId: '26BME014', name: 'Sreeenivas Prasad Prabhu', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME015': { memberId: '26BME015', name: 'Gokul Krishna k', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME016': { memberId: '26BME016', name: 'FARIS RAHMAN A P', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME017': { memberId: '26BME017', name: 'Anex Antony C', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME018': { memberId: '26BME018', name: 'ALBY SUNU JOSEPH', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME019': { memberId: '26BME019', name: 'Muhammad Asif Ansari', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME020': { memberId: '26BME020', name: 'Nafih Jidan K M', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME021': { memberId: '26BME021', name: 'Pranav P', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME022': { memberId: '26BME022', name: 'A K ROHIT', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME023': { memberId: '26BME023', name: 'Aamy Baiju', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME024': { memberId: '26BME024', name: 'Sravan J N', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME025': { memberId: '26BME025', name: 'Arwyn Saju', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME026': { memberId: '26BME026', name: 'Abhirami S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME027': { memberId: '26BME027', name: 'Agasree Gopindran', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME028': { memberId: '26BME028', name: 'Amrutha R', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME029': { memberId: '26BME029', name: 'Krishnaja S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME030': { memberId: '26BME030', name: 'Abhinav k', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME031': { memberId: '26BME031', name: 'Abhijith S Das', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME032': { memberId: '26BME032', name: 'Adhil Backer A', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME033': { memberId: '26BME033', name: 'NOORA FATHIMA B S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME034': { memberId: '26BME034', name: 'ASEEL K', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME035': { memberId: '26BME035', name: 'Kiran J Sebastian', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME036': { memberId: '26BME036', name: 'Aarif Nazar', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME037': { memberId: '26BME037', name: 'Arjun S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME038': { memberId: '26BME038', name: 'NIDHINSABU', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME039': { memberId: '26BME039', name: 'KASINATHAN M P', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BCH040': { memberId: '26BCH040', name: 'Aafiya Junide', programme: 'B.Tech', department: 'CHEMICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BCH041': { memberId: '26BCH041', name: 'Anugraha Asok', programme: 'B.Tech', department: 'CHEMICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BCH042': { memberId: '26BCH042', name: 'Riya Biju', programme: 'B.Tech', department: 'CHEMICAL ENGINEERING', semester: 'S3', joinYear: 2026, status: 'Active' },
  '26BME043': { memberId: '26BME043', name: 'AMAL S', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S7', joinYear: 2026, status: 'Active' },
  '26BME044': { memberId: '26BME044', name: 'Rohit D Mangalassery', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME045': { memberId: '26BME045', name: 'Anna Roman', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S7', joinYear: 2026, status: 'Active' },
  '26BME046': { memberId: '26BME046', name: 'AFNAN N', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME047': { memberId: '26BME047', name: 'Suryajith Sunil', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' },
  '26BME048': { memberId: '26BME048', name: 'Karthik Troy', programme: 'B.Tech', department: 'MECHANICAL ENGINEERING', semester: 'S5', joinYear: 2026, status: 'Active' }
};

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

function isOriginAllowed(origin, req) {
  if (!origin) return true;
  if (typeof origin !== 'string') return false;
  const normalized = origin.trim().replace(/\/+$/, '').toLowerCase();
  const reqHost = req && (req.headers['x-forwarded-host'] || req.headers.host);
  if (reqHost) {
    try {
      const originUrl = new URL(normalized);
      const allowedHost = String(reqHost).split(',')[0].trim().toLowerCase().replace(/:443$/, '');
      if (originUrl.protocol === 'https:' && originUrl.host === allowedHost) return true;
    } catch {}
  }
  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  const allowlist = new Set([DEFAULT_ALLOWED_ORIGIN, ...envOrigins]);
  if (allowlist.has(normalized)) return true;
  const isProd = process.env.VERCEL_ENV === 'production';
  if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(normalized)) return true;
  return false;
}

function checkMemoryRateLimit(key, limit, windowSec) {
  const now = Date.now();
  if (memoryRateLimits.size > 2000) {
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
  return { allowed: entry.count <= limit, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

async function checkRateLimit(key, limit, windowSec) {
  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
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
          return {
            allowed: count <= limit,
            retryAfter: Number.isFinite(ttl) && ttl > 0 ? ttl : windowSec
          };
        }
      }
    } catch {}
  }
  return checkMemoryRateLimit(key, limit, windowSec);
}

function maskMemberName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified Member';
  return parts.map(p => {
    if (p.length <= 2) return p[0] + '*';
    return p[0] + '*'.repeat(Math.min(4, p.length - 2)) + p[p.length - 1];
  }).join(' ');
}

async function handler(req, res) {
  const origin = req.headers['origin'];
  if (!isOriginAllowed(origin, req)) {
    return res.status(403).json({ valid: false, error: 'Forbidden: Origin not allowed.' });
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ valid: false, error: 'Method Not Allowed' });

  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return res.status(413).json({ valid: false, error: 'Payload too large.' });
  }

  const ip = getClientIp(req);
  const limit = await checkRateLimit(`rl:verifymember:${ip}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_SEC);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return res.status(429).json({ valid: false, error: 'Too many verification attempts. Please wait a few minutes.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).json({ valid: false, error: 'Payload too large.' });
    }
    try { body = JSON.parse(body); } catch { return res.status(400).json({ valid: false, error: 'Invalid JSON.' }); }
  }

  const rawId = String((body && body.memberId) || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const eventId = String((body && body.eventId) || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');

  if (!rawId || rawId.length < 5 || rawId.length > 20) {
    return res.status(200).json({ valid: false, error: 'Please enter a valid Member ID (e.g. 26BME001).' });
  }

  try {
    let memberRecord = null;

    // 1. Check live Firebase RTDB /member_registry/<memberId> first (supports Admin edits & new 2027+ members)
    try {
      const rtdbRes = await fetch(`${FIREBASE_RTDB_URL}/member_registry/${encodeURIComponent(rawId)}.json`, {
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
      });
      if (rtdbRes.ok) {
        const val = await rtdbRes.json();
        if (val && typeof val === 'object') {
          memberRecord = val;
        }
      }
    } catch (_) {}

    // 2. Fall back to official 2026 seed directory if RTDB individual lookup unavailable or not yet seeded
    if (!memberRecord && Object.hasOwn(SEED_MEMBERS_2026, rawId)) {
      memberRecord = SEED_MEMBERS_2026[rawId];
    }

    if (!memberRecord) {
      return res.status(200).json({ valid: false, error: `Member ID "${rawId}" was not found in the ISHMT TKMCE directory.` });
    }

    if (String(memberRecord.status || 'Active').toLowerCase() !== 'active') {
      return res.status(200).json({ valid: false, error: `Member ID "${rawId}" is currently Inactive.` });
    }

    // 3. Check if Member ID has already claimed a discount for this specific event
    let alreadyClaimed = false;
    if (eventId) {
      try {
        const claimRes = await fetch(`${FIREBASE_RTDB_URL}/event_member_claims/${encodeURIComponent(eventId)}/${encodeURIComponent(rawId)}.json`, {
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
        });
        if (claimRes.ok) {
          const claimVal = await claimRes.json();
          if (claimVal) alreadyClaimed = true;
        }
      } catch (_) {}
    }

    return res.status(200).json({
      valid: true,
      memberId: rawId,
      maskedName: maskMemberName(memberRecord.name),
      programme: memberRecord.programme || '',
      department: memberRecord.department || '',
      semester: memberRecord.semester || '',
      alreadyClaimed
    });
  } catch (err) {
    console.error('[API/verify-member] Error:', err);
    return res.status(500).json({ valid: false, error: 'Unable to verify Member ID right now. Please try again.' });
  }
}

handler._internal = { SEED_MEMBERS_2026, maskMemberName };
module.exports = handler;
