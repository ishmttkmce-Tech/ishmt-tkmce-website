# ISHMT TKMCE Chapter - Security Architecture & Documentation

## 1. Authentication Architecture (Firebase Native Auth)
- **Engine**: Firebase Native Authentication with verified JWT ID tokens.
- **Client Endpoints**:
  - `#/login` - Enterprise email and password login page.
  - `#/admin` - Protected Admin Control Studio.
- **Security Features**:
  - No hardcoded passwords, hidden query URLs, or fake client-side `isAdmin` variables exist in the codebase.
  - Admin state is determined strictly by `firebase.auth().currentUser` and authenticated session tokens.
  - Route guards asynchronously wait for token validation (`AuthService.waitForAuthReady()`) before resolving route permissions.
  - Unauthorized visitors or bots attempting to reach `#/admin` are immediately blocked and bounced to `#/login`.
  - All admin UI elements (management panels, upload zones, edit/delete action buttons) are completely omitted from the DOM for public users.

---

## 2. Database Security Rules

### A. Firebase Realtime Database Rules (`database.rules.json`)
Paste or deploy the rules from `database.rules.json` into **Firebase Console > Realtime Database > Rules**:

```json
{
  "rules": {
    "ishmt_master_blueprint": {
      ".read": true,
      ".write": "auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)",
      ".validate": "newData.isString() && newData.val().length <= 5000000"
    },
    "admins": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": false
      }
    },
    "gallery_settings": {
      ".read": true,
      ".write": "auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)"
    },
    "blocked_commenters": {
      ".read": "auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)",
      "$uid": {
        ".read": "auth != null && (auth.uid === $uid || (auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)))",
        ".write": "auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)"
      }
    },
    "comment_audit": {
      ".read": "auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)",
      "$commentId": {
        ".write": "(auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)) || (!data.exists() && newData.exists() && auth != null && auth.token.email_verified === true && root.child('gallery_settings').child('commentsEnabled').val() !== false && !root.child('blocked_commenters').child(auth.uid).exists() && newData.child('uid').val() === auth.uid && newData.child('email').val() === auth.token.email)"
      }
    },
    "gallery_engagement": {
      ".read": true,
      "$postId": {
        "likes": {
          ".write": "(auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)) || (!data.exists() && (newData.val() === 0 || newData.val() === 1)) || (data.exists() && (newData.val() === data.val() + 1 || newData.val() === data.val() - 1))",
          ".validate": "newData.isNumber() && newData.val() >= 0"
        },
        "comments": {
          "$commentId": {
            ".write": "(auth != null && auth.token.email_verified === true && (auth.token.admin === true || root.child('admins').child(auth.uid).val() === true)) || (!data.exists() && newData.exists() && auth != null && auth.token.email_verified === true && root.child('gallery_settings').child('commentsEnabled').val() !== false && !root.child('blocked_commenters').child(auth.uid).exists() && root.child('comment_audit').child($commentId).child('uid').val() === auth.uid && newData.child('uid').val() === auth.uid && (root.child('gallery_settings').child('requireApproval').val() !== true || newData.child('status').val() === 'pending'))"
          }
        }
      }
    }
  }
}
```
> See [`database.rules.json`](database.rules.json) for the complete `.validate` schema rules.

- **Public Blueprint Read (`.read: true` on `ishmt_master_blueprint`)**: Any visitor on phone, tablet, or PC can read the published site data, events, and gallery.
- **Strict Admin Blueprint Write**: Only authenticated administrators with a verified email (`auth.token.email_verified === true`) AND either the Firebase custom claim `admin: true` or an entry in `/admins/<uid>: true` can write `ishmt_master_blueprint`, capped at 5 MB string payload.
- **Locked Admin Allowlist (`/admins/$uid`)**: Users may read only their own entry; client writes are completely blocked (managed only via Firebase Console or Admin SDK).
- **Verified Gallery Comments (`gallery_engagement`, `comment_audit`, `blocked_commenters`, `gallery_settings`)**:
  - Public visitors must sign in with a verified Google account to post a comment (`uid` + `email` bound to `auth.uid` / `auth.token.email`).
  - Commenter email addresses are stored in `comment_audit` (readable **only** by verified Admins, never public).
  - External URLs, profanity/vulgarity, and repeat-offender blocked UIDs (`blocked_commenters`) are rejected. Admins can approve pending comments, delete comments, block/unblock users, and toggle comments or pre-moderation in the Gallery Admin panel.
- **Event Registration & Member ID Registry (`member_registry`, `event_pricing`, `event_member_claims`, `event_registrations`)**:
  - `member_registry` root `.read` and `.write` are **Admin-only** so the full club member directory cannot be scraped publicly; individual lookup `/member_registry/$memberId` (`.read: true`) + `/api/verify-member` returns only verification status and a privacy-masked name (`D**** J M***`).
  - `event_pricing` stores public read / Admin-only write event fee rules (`status`, `registrationMode`, `baseFee`, `memberFee`, `oneDiscountPerMember`) so Firebase enforces server-side fee parity.
  - `event_member_claims/$eventId/$memberId` requires the Member ID to be `Active` in `member_registry`, the event `status` to be `'Upcoming'`, and enforces create-once (`.write: "!data.exists() || isAdmin"`) so each Member ID can claim the event discount at most once.
  - `event_registrations` allows public create-only (`.write: "!data.exists() || isAdmin"`) with strict schema & server-side verification (`Fee` must match `event_pricing.baseFee` or `memberFee`, `Is_Member === 'Yes'` requires an `Active` record in `member_registry` without a prior claim, email/phone regex validated, and `.read` strictly **Admin-only**).

---

### B. Cloud Firestore Security Rules (If Using Firestore)
If Cloud Firestore is enabled in Firebase Console, ensure writes require verified admin status:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /ishmt_site/{docId} {
      allow read: if true;
      allow write: if request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.admin == true;
    }
  }
}
```

> **Note**: Supabase PostgreSQL is **not active** in this project (all cloud persistence runs through Firebase RTDB/Firestore and Vercel KV / Upstash Redis).

---

## 3. How to Create & Authorize an Admin User in Firebase
1. Open the [Firebase Console](https://console.firebase.google.com/).
2. Select your project: **`ishmt-tkmce`**.
3. In **Authentication > Sign-in method**, ensure **Email/Password** (for Admins) and **Google** (for verified public gallery commenters) are enabled, and confirm `ishmt-tkmce-website.vercel.app` is listed under **Authentication > Settings > Authorized domains**.
4. In **Authentication > Users**, click **Add user** and enter the Administrator Email (e.g. `ishmt@tkmce.ac.in`) and a strong, unique Master Password, ensuring the email is marked **verified**.
5. Authorize the user for admin access in **both** layers:
   - **Backend API (`/api/site-data`)**: Set the `admin: true` custom claim on the Firebase user OR add their email to the `ADMIN_ALLOWED_EMAILS` environment variable in Vercel (comma-separated, case-insensitive).
   - **Realtime Database (`database.rules.json`)**: Either set the `admin: true` custom claim on the user's token OR add `/admins/<uid>: true` in Firebase Realtime Database.
6. Log in at `https://ishmt-tkmce-website.vercel.app/#/login` with these credentials.

---

## 4. API Key, Endpoint Authorization & Security Headers Audit
- **Client-Side Keys**: Firebase configuration (`apiKey`, `authDomain`, `projectId`, `appId`, `databaseURL`) in `main.js` are public client identifiers. They identify the Firebase project to Google APIs and are safe to expose because backend data security is enforced by Firebase Auth, Database Rules, and server-side JWT verification.
- **Server-Side Secrets**: SMTP credentials, Resend email keys, Vercel KV / Upstash Redis REST tokens (`KV_REST_API_*` / `UPSTASH_REDIS_REST_*`), `ADMIN_ALLOWED_EMAILS`, and `ALLOWED_ORIGINS` live strictly in `.env` / Vercel Environment Variables and are never bundled into client scripts.
- **Serverless API Protection (`/api/site-data`)**:
  - `POST /api/site-data` requires an `Authorization: Bearer <idToken>` header and cryptographically verifies the Firebase JWT ID token using `node:crypto` (`RS256`) against Google's official Firebase X.509 certificates (`securetoken.google.com/ishmt-tkmce`, checking `aud`, `iss`, `sub`, `exp`, `iat`, `auth_time`, and `email_verified === true`).
  - Admin authorization requires `payload.admin === true` custom claim **or** a match in `ADMIN_ALLOWED_EMAILS` (returning `403 Forbidden` otherwise).
  - Enforces a 2 MiB body size cap, structural blueprint schema validation, per-IP/admin rate limiting (`60 req / 60s`), and explicit `ALLOWED_ORIGINS` CORS checking.
- **Contact Endpoint Protection (`/api/contact`)**:
  - HTML-escapes all user fields (`escapeHtml`) before email rendering, enforces strict field length / payload size caps (`16 KiB`), honeypot + minimum form render timing checks, and multi-tier rate limiting (per-IP, per-email, and daily circuit breaker).
- **HTTP Security Headers (`vercel.json`)**:
  - Enforces strict `Content-Security-Policy` (no `'unsafe-inline'` in `script-src`, `frame-ancestors 'none'`, `object-src 'none'`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on `/api/*`.
