/**
 * ISHMT TKMCE Chapter - Contact & Inquiry API Route
 * Secure Backend Handler for Student Chapter & Regional Inquiries
 * Routes inquiries directly to ishmt@tkmce.ac.in
 */

const MAX_BODY_BYTES = 16 * 1024; // 16 KB
const MAX_NAME_LEN = 100;
const MAX_EMAIL_LEN = 254;
const MAX_PHONE_LEN = 30;
const MAX_SUBJECT_LEN = 150;
const MIN_MESSAGE_LEN = 5;
const MAX_MESSAGE_LEN = 4000;
const MIN_FORM_DURATION_MS = 1500;

const IP_RATE_LIMIT_MAX = 15;
const IP_RATE_LIMIT_WINDOW_SEC = 600; // 10 min
const EMAIL_RATE_LIMIT_MAX = 3;
const EMAIL_RATE_LIMIT_WINDOW_SEC = 600; // 10 min
const DAILY_GLOBAL_LIMIT_MAX = 250;
const DAILY_GLOBAL_WINDOW_SEC = 86400; // 24 hours

const DEFAULT_ALLOWED_ORIGIN = 'https://ishmt-tkmce-website.vercel.app';
const EMAIL_REGEX = /^[^\s@<>'"\\]+@[^\s@<>'"\\]+\.[^\s@<>'"\\]+$/;

const memoryRateLimits = new Map();

/**
 * Escape HTML special characters to prevent HTML injection in email templates.
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  return allowed;
}

/**
 * In-memory fixed-window rate limiter fallback.
 */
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
  const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  return {
    allowed: entry.count <= limit,
    retryAfter
  };
}

/**
 * Rate limit via KV/Upstash REST API when configured, falling back to in-memory Map.
 */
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
      console.warn('[ISHMT Contact System] KV rate-limit fallback to memory:', rlErr.message);
    }
  }

  return checkMemoryRateLimit(key, limit, windowSec);
}

/**
 * Parse and enforce JSON body limit (<= 16 KB).
 */
function parseAndValidateBodySize(req) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return { status: 413, error: 'Payload too large. Maximum allowed size is 16 KB.' };
  }

  if (req.body === undefined || req.body === null) {
    return { status: 400, error: 'Invalid JSON payload.' };
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload too large. Maximum allowed size is 16 KB.' };
    }
    try {
      const parsed = JSON.parse(req.body);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { status: 400, error: 'Invalid JSON payload.' };
      }
      return { body: parsed };
    } catch {
      return { status: 400, error: 'Invalid JSON payload.' };
    }
  }

  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload too large. Maximum allowed size is 16 KB.' };
    }
    try {
      const parsed = JSON.parse(req.body.toString('utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { status: 400, error: 'Invalid JSON payload.' };
      }
      return { body: parsed };
    } catch {
      return { status: 400, error: 'Invalid JSON payload.' };
    }
  }

  if (typeof req.body === 'object' && !Array.isArray(req.body)) {
    const serializedLen = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (serializedLen > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload too large. Maximum allowed size is 16 KB.' };
    }
    return { body: req.body };
  }

  return { status: 400, error: 'Invalid JSON payload.' };
}

async function handler(req, res) {
  const originAllowed = applyCors(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (!originAllowed) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Origin not allowed.'
    });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'Method Not Allowed. Only POST inquiries are accepted.'
    });
  }

  try {
    // 1. IP Rate Limit (60 requests / 10 min per IP)
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimit(`rl:contact:ip:${clientIp}`, IP_RATE_LIMIT_MAX, IP_RATE_LIMIT_WINDOW_SEC);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfter));
      return res.status(429).json({
        success: false,
        error: 'Too many requests from this network. Please wait a few minutes before trying again.'
      });
    }

    // 2. Body Size & JSON Parsing
    const parsedResult = parseAndValidateBodySize(req);
    if (parsedResult.error) {
      return res.status(parsedResult.status).json({
        success: false,
        error: parsedResult.error
      });
    }

    const body = parsedResult.body;
    const { name, email, telephone, subject, message, website, formRenderedAt } = body;

    // 3. Anti-Spam Checks (Honeypot & Minimum Form Timing)
    if (typeof website === 'string' && website.trim().length > 0) {
      return res.status(400).json({ success: false, error: 'Invalid submission.' });
    }

    if (formRenderedAt !== undefined && formRenderedAt !== null && formRenderedAt !== '') {
      const renderedMs = Number(formRenderedAt);
      if (!Number.isFinite(renderedMs) || Date.now() - renderedMs < MIN_FORM_DURATION_MS) {
        return res.status(400).json({
          success: false,
          error: 'Submission was too fast. Please wait a moment and try again.'
        });
      }
    }

    // 4. Strict Field & Length Validation
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'Name is required.' });
    }
    if (name.trim().length > MAX_NAME_LEN) {
      return res.status(400).json({ success: false, error: `Name must be ${MAX_NAME_LEN} characters or fewer.` });
    }

    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail.length > MAX_EMAIL_LEN || !EMAIL_REGEX.test(trimmedEmail)) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    if (telephone !== undefined && telephone !== null && telephone !== '') {
      if (typeof telephone !== 'string' && typeof telephone !== 'number') {
        return res.status(400).json({ success: false, error: 'Telephone format is invalid.' });
      }
      if (String(telephone).trim().length > MAX_PHONE_LEN) {
        return res.status(400).json({
          success: false,
          error: `Telephone must be ${MAX_PHONE_LEN} characters or fewer.`
        });
      }
    }

    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      return res.status(400).json({ success: false, error: 'Subject is required.' });
    }
    if (subject.trim().length > MAX_SUBJECT_LEN) {
      return res.status(400).json({
        success: false,
        error: `Subject must be ${MAX_SUBJECT_LEN} characters or fewer.`
      });
    }

    if (!message || typeof message !== 'string' || message.trim().length < MIN_MESSAGE_LEN) {
      return res.status(400).json({
        success: false,
        error: `Message must be at least ${MIN_MESSAGE_LEN} characters.`
      });
    }
    if (message.trim().length > MAX_MESSAGE_LEN) {
      return res.status(400).json({
        success: false,
        error: `Message must be ${MAX_MESSAGE_LEN} characters or fewer.`
      });
    }

    // Sanitize text inputs against header injection
    const cleanName = name.trim().replace(/[\r\n]+/g, ' ');
    const cleanEmail = trimmedEmail.replace(/[\r\n]+/g, '');
    const cleanPhone =
      telephone !== undefined && telephone !== null && String(telephone).trim()
        ? String(telephone).trim().replace(/[\r\n]+/g, ' ')
        : 'Not provided';
    const cleanSubject = subject.trim().replace(/[\r\n]+/g, ' ');
    const cleanMessage = message.trim();

    // 5. Email & Global Daily Circuit Breaker Rate Limits
    const normalizedEmail = cleanEmail.toLowerCase();
    const emailLimit = await checkRateLimit(
      `rl:contact:email:${normalizedEmail}`,
      EMAIL_RATE_LIMIT_MAX,
      EMAIL_RATE_LIMIT_WINDOW_SEC
    );
    if (!emailLimit.allowed) {
      res.setHeader('Retry-After', String(emailLimit.retryAfter));
      return res.status(429).json({
        success: false,
        error: 'Too many inquiries sent from this email address. Please try again later.'
      });
    }

    const dayKey = new Date().toISOString().slice(0, 10);
    const dailyLimit = await checkRateLimit(
      `rl:contact:daily:${dayKey}`,
      DAILY_GLOBAL_LIMIT_MAX,
      DAILY_GLOBAL_WINDOW_SEC
    );
    if (!dailyLimit.allowed) {
      res.setHeader('Retry-After', String(dailyLimit.retryAfter));
      return res.status(429).json({
        success: false,
        error: 'Daily inquiry capacity reached. Please email ishmt@tkmce.ac.in directly.'
      });
    }

    const targetRecipient = process.env.CONTACT_RECEIVER_EMAIL || 'ishmt@tkmce.ac.in';
    const timestamp = new Date().toISOString();

    const safeNameHtml = escapeHtml(cleanName);
    const safeEmailHtml = escapeHtml(cleanEmail);
    const safePhoneHtml = escapeHtml(cleanPhone);
    const safeSubjectHtml = escapeHtml(cleanSubject);
    const safeMessageHtml = escapeHtml(cleanMessage);
    const safeTimestampHtml = escapeHtml(timestamp);

    console.log(`[ISHMT Contact System] Processing inquiry (${cleanEmail.length} char email) -> ${targetRecipient}`);

    // 6. Verify Email Provider Configuration
    const hasResend = Boolean(process.env.RESEND_API_KEY);
    const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

    if (!hasResend && !hasSmtp) {
      console.error('[ISHMT Contact System] Neither Resend nor SMTP credentials are configured.');
      return res.status(503).json({
        success: false,
        error: 'Contact email service is not configured.'
      });
    }

    // 7. Dispatch via Resend or SMTP (Nodemailer)
    let emailDispatched = false;

    if (hasResend) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || 'ISHMT TKMCE <onboarding@resend.dev>',
            to: [targetRecipient],
            reply_to: cleanEmail,
            subject: `[ISHMT Website Inquiry] ${cleanSubject}`,
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #E5E7EB; border-radius: 8px;">
                <div style="background-color: #800000; padding: 16px; border-radius: 6px; text-align: center; color: white;">
                  <h2 style="margin: 0;">ISHMT TKMCE Students Chapter</h2>
                  <p style="margin: 4px 0 0; font-size: 14px;">New Public Inquiry Received</p>
                </div>
                <div style="padding: 20px 0;">
                  <p><strong>Sender Name:</strong> ${safeNameHtml}</p>
                  <p><strong>Email:</strong> <a href="mailto:${safeEmailHtml}">${safeEmailHtml}</a></p>
                  <p><strong>Telephone:</strong> ${safePhoneHtml}</p>
                  <p><strong>Subject:</strong> ${safeSubjectHtml}</p>
                  <p><strong>Received At:</strong> ${safeTimestampHtml}</p>
                  <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 20px 0;" />
                  <p><strong>Message:</strong></p>
                  <div style="background-color: #F9FAFB; padding: 16px; border-radius: 6px; white-space: pre-wrap; font-size: 14px; line-height: 1.6; color: #1F2937;">${safeMessageHtml}</div>
                </div>
                <div style="font-size: 12px; color: #6B7280; text-align: center; border-top: 1px solid #E5E7EB; padding-top: 12px;">
                  Sent via ISHMT Student Chapter Website at TKM College of Engineering, Kollam.
                </div>
              </div>
            `
          })
        });

        if (response.ok) {
          emailDispatched = true;
          console.log('[ISHMT Contact System] Email successfully dispatched via Resend API.');
        } else {
          console.error('[ISHMT Contact System] Resend API returned non-OK status:', response.status);
        }
      } catch (apiErr) {
        console.error('[ISHMT Contact System] Resend dispatch attempt failed:', apiErr.message);
      }
    } else if (hasSmtp) {
      try {
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: parseInt(process.env.SMTP_PORT || '587', 10),
          secure: process.env.SMTP_SECURE === 'true',
          connectionTimeout: 8000,
          socketTimeout: 8000,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
          }
        });

        await transporter.sendMail({
          from: `"ISHMT Website Inquiry" <${process.env.SMTP_USER}>`,
          to: targetRecipient,
          replyTo: cleanEmail,
          subject: `[ISHMT Inquiry] ${cleanSubject}`,
          text: `From: ${cleanName} (${cleanEmail})\nPhone: ${cleanPhone}\nSubject: ${cleanSubject}\n\nMessage:\n${cleanMessage}`,
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px;">
              <h2 style="color: #800000;">New Inquiry for ISHMT TKMCE</h2>
              <p><strong>Name:</strong> ${safeNameHtml}</p>
              <p><strong>Email:</strong> <a href="mailto:${safeEmailHtml}">${safeEmailHtml}</a></p>
              <p><strong>Telephone:</strong> ${safePhoneHtml}</p>
              <p><strong>Subject:</strong> ${safeSubjectHtml}</p>
              <blockquote style="background: #f4f4f4; padding: 12px; border-left: 4px solid #800000; white-space: pre-wrap;">${safeMessageHtml}</blockquote>
            </div>
          `
        });
        emailDispatched = true;
        console.log('[ISHMT Contact System] Email successfully dispatched via Nodemailer SMTP.');
      } catch (smtpErr) {
        console.error('[ISHMT Contact System] SMTP dispatch attempt failed:', smtpErr.message);
      }
    }

    if (!emailDispatched) {
      return res.status(502).json({
        success: false,
        error: 'Unable to deliver inquiry right now. Please try again or email ishmt@tkmce.ac.in directly.'
      });
    }

    return res.status(200).json({
      success: true,
      delivered: true,
      recipient: targetRecipient,
      message: `Thank you, ${cleanName}! Your message has been received and routed directly to ${targetRecipient}. Our chapter team will get back to you shortly.`
    });
  } catch (err) {
    console.error('[ISHMT Contact System] Unexpected Server Error:', err);
    return res.status(500).json({
      success: false,
      error: 'An internal error occurred while processing your inquiry. Please email directly at ishmt@tkmce.ac.in.'
    });
  }
}

handler._internal = {
  escapeHtml,
  isOriginAllowed,
  resetRateLimits: () => {
    memoryRateLimits.clear();
  }
};

module.exports = handler;
