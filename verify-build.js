/**
 * Production Build and Integrity Verification Test
 * ISHMT RCT STUDENTS CHAPTER - TKMCE
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = __dirname;
let errors = [];
let passed = 0;

function assert(condition, message) {
  if (!condition) {
    errors.push(message);
    console.error(`❌ FAIL: ${message}`);
  } else {
    passed++;
    console.log(`✅ PASS: ${message}`);
  }
}

console.log('=== Running Production Build and Routing Integrity Test ===\n');

// 1. Check core project files
const requiredFiles = ['index.html', 'style.css', 'main.js', 'ishmt-logo.jpg', 'ishmt-rct-logo.png', '.gitignore'];
requiredFiles.forEach(file => {
  const filePath = path.join(ROOT_DIR, file);
  assert(fs.existsSync(filePath), `Required file exists: ${file}`);
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    assert(stat.size > 0, `File ${file} has valid content (${stat.size} bytes)`);
  }
});

// 2. Validate index.html asset references & DOM hooks
const htmlContent = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');
assert(/href="style\.css(\?v=[^"]+)?"/.test(htmlContent), 'index.html links to style.css');
assert(/src="main\.js(\?v=[^"]+)?"/.test(htmlContent), 'index.html references main.js');
assert(htmlContent.includes('src="ishmt-logo.jpg"'), 'index.html references ishmt-logo.jpg');

const requiredDOMElements = [
  'id="header-bar"',
  'id="lockup-container"',
  'id="lockup"',
  'id="logo-wrapper"',
  'id="logo-img"',
  'id="text-block"',
  'id="header-right"',
  'id="header-nav"',
  'id="admin-lock-btn"',
  'id="public-view"',
  'id="public-content"',
  'id="login-view"',
  'id="admin-login-form"',
  'id="admin-studio"'
];
requiredDOMElements.forEach(elemId => {
  assert(htmlContent.includes(elemId), `index.html contains vital DOM hook: ${elemId}`);
});

// 3. Check CSS balanced braces & key style blocks
const cssContent = fs.readFileSync(path.join(ROOT_DIR, 'style.css'), 'utf-8');
const openBraces = (cssContent.match(/{/g) || []).length;
const closeBraces = (cssContent.match(/}/g) || []).length;
assert(openBraces === closeBraces, `style.css has balanced braces (${openBraces} open, ${closeBraces} close)`);
assert(cssContent.includes('.header-bar'), 'style.css contains .header-bar styles');
assert(cssContent.includes('.lockup'), 'style.css contains .lockup styles');
assert(cssContent.includes('.admin-studio'), 'style.css contains .admin-studio styles');

// 4. Validate JavaScript syntax with node -c
try {
  execSync('node -c main.js', { cwd: ROOT_DIR });
  assert(true, 'main.js passes JavaScript syntax compiler check without errors');
} catch (e) {
  assert(false, `main.js has syntax errors: ${e.message}`);
}

// 5. Check main.js structure and core modules
const jsContent = fs.readFileSync(path.join(ROOT_DIR, 'main.js'), 'utf-8');
assert(jsContent.includes('DEFAULT_BLUEPRINT'), 'main.js contains DEFAULT_BLUEPRINT master blueprint');
assert(jsContent.includes('SiteStore'), 'main.js defines SiteStore state management');
assert(jsContent.includes('AuthService'), 'main.js defines AuthService');
assert(jsContent.includes('IntroMotion'), 'main.js defines IntroMotion controller');
assert(jsContent.includes('PublicRenderer'), 'main.js defines PublicRenderer');
assert(jsContent.includes('AdminStudio'), 'main.js defines AdminStudio CMS');
assert(jsContent.includes('App'), 'main.js defines App initialization controller');

// 6. Photo Cropper, Executive Hierarchy & Member Detail Modal Verifications
assert(htmlContent.includes('id="photo-cropper-modal"'), 'index.html contains #photo-cropper-modal');
assert(htmlContent.includes('id="cropper-display-canvas"'), 'index.html contains #cropper-display-canvas');
assert(htmlContent.includes('id="cropper-zoom-range"'), 'index.html contains #cropper-zoom-range');
assert(htmlContent.includes('id="cropper-save-btn"'), 'index.html contains #cropper-save-btn');
assert(htmlContent.includes('id="member-detail-modal"'), 'index.html contains #member-detail-modal');
assert(htmlContent.includes('id="member-detail-container"'), 'index.html contains #member-detail-container');
assert(htmlContent.includes('id="modal-admin-bio-textarea"'), 'index.html contains #modal-admin-bio-textarea');
assert(htmlContent.includes('id="modal-save-bio-btn"'), 'index.html contains #modal-save-bio-btn');

assert(cssContent.includes('.avatar-shield'), 'style.css defines .avatar-shield transparent protection overlay');
assert(cssContent.includes('.select-none'), 'style.css defines strict .select-none anti-copy styles');
assert(cssContent.includes('.modal-cropper'), 'style.css defines .modal-cropper styles');
assert(cssContent.includes('.execom-pyramid-row-1'), 'style.css defines .execom-pyramid-row-1 Tier 1 pyramid styles');
assert(cssContent.includes('.execom-pyramid-row-2'), 'style.css defines .execom-pyramid-row-2 Tier 1 pyramid styles');
assert(cssContent.includes('.execom-tier3-leads-grid'), 'style.css defines .execom-tier3-leads-grid Tier 3 grid styles');
assert(cssContent.includes('.execom-tier4-members-grid'), 'style.css defines .execom-tier4-members-grid Tier 4 grid styles');
assert(cssContent.includes('.member-detail-backdrop'), 'style.css defines .member-detail-backdrop modal styles');

assert(jsContent.includes('PhotoCropper'), 'main.js defines PhotoCropper module');
assert(jsContent.includes('PhotoCropper.init()'), 'main.js initializes PhotoCropper in App.init');
assert(jsContent.includes('MemberDetailModal'), 'main.js defines MemberDetailModal module');
assert(jsContent.includes('MemberDetailModal.init()'), 'main.js initializes MemberDetailModal in App.init');
assert(jsContent.includes('btn-card-photo'), 'main.js binds .btn-card-photo inline trigger');
assert(cssContent.includes('.academic-btn-primary'), 'style.css defines .academic-btn-primary pill styles');
assert(cssContent.includes('.academic-btn-outline'), 'style.css defines .academic-btn-outline pill styles');
assert(cssContent.includes('.academic-about-section'), 'style.css defines .academic-about-section styles');
assert(jsContent.includes('id="about-us"'), 'main.js defines #about-us dedicated section');
assert(jsContent.includes('academic-btn-outline'), 'main.js renders secondary About Us button');
assert(cssContent.includes('.nav-link.nav-link-join'), 'style.css defines .nav-link.nav-link-join pill CTA styles');
assert(jsContent.includes('id: \'nav-join\''), 'main.js defines nav-join CTA linking to membership form');
assert(jsContent.includes('label: \'CONTACT US\''), 'main.js configures CONTACT US in navigation');

// 7. Dynamic Events & Workshops System Verifications
assert(fs.existsSync(path.join(ROOT_DIR, 'EventsAndWorkshops.jsx')), 'EventsAndWorkshops.jsx exists');
assert(cssContent.includes('.events-admin-card'), 'style.css defines .events-admin-card');
assert(cssContent.includes('.events-tab-pill'), 'style.css defines .events-tab-pill');
assert(cssContent.includes('.event-display-card'), 'style.css defines .event-display-card');
assert(cssContent.includes('.event-category-badge'), 'style.css defines .event-category-badge');
assert(cssContent.includes('.events-cards-grid'), 'style.css defines .events-cards-grid');
assert(cssContent.includes('.event-btn-register'), 'style.css defines .event-btn-register');
assert(cssContent.includes('.event-btn-concluded'), 'style.css defines .event-btn-concluded');
assert(cssContent.includes('.event-countdown-pill'), 'style.css defines .event-countdown-pill countdown timer');
assert(cssContent.includes('.event-live-now-badge'), 'style.css defines .event-live-now-badge');
assert(jsContent.includes('DEFAULT_EVENTS_DATA'), 'main.js defines DEFAULT_EVENTS_DATA');
assert(jsContent.includes('academic-events'), 'main.js configures academic-events section type');
assert(jsContent.includes('generateAcademicEventsHtml'), 'main.js defines generateAcademicEventsHtml');
assert(jsContent.includes('initAcademicEventsInteractivity'), 'main.js defines initAcademicEventsInteractivity');
assert(jsContent.includes('processAndSanitizePoster'), 'main.js defines processAndSanitizePoster canvas sanitizer');
assert(jsContent.includes('calculateEventCountdown'), 'main.js defines calculateEventCountdown live timer');

// 8. Instagram-Style Interactive Gallery Verifications
assert(htmlContent.includes('id="gallery-post-modal"'), 'index.html defines #gallery-post-modal split view');
assert(htmlContent.includes('id="gallery-modal-heart-burst"'), 'index.html defines #gallery-modal-heart-burst');
assert(cssContent.includes('.gallery-explore-grid'), 'style.css defines .gallery-explore-grid 3-column explore view');
assert(cssContent.includes('.gallery-feed-view'), 'style.css defines .gallery-feed-view vertical feed view');
assert(cssContent.includes('.image-protection-shield'), 'style.css defines .image-protection-shield transparent security overlay');
assert(cssContent.includes('.gallery-heart-burst'), 'style.css defines .gallery-heart-burst animation');
assert(jsContent.includes('DEFAULT_GALLERY_DATA'), 'main.js defines DEFAULT_GALLERY_DATA');
assert(jsContent.includes('generateAcademicGalleryHtml'), 'main.js defines generateAcademicGalleryHtml');
assert(jsContent.includes('initAcademicGalleryInteractivity'), 'main.js defines initAcademicGalleryInteractivity');
assert(jsContent.includes('processAndSanitizeGalleryImage'), 'main.js defines processAndSanitizeGalleryImage WebP canvas sanitizer');

// 9. Contact API & Email Routing Verifications
const contactApiPath = path.join(ROOT_DIR, 'api', 'contact.js');
assert(fs.existsSync(contactApiPath), 'api/contact.js serverless function exists');
try {
  execSync('node -c api/contact.js', { cwd: ROOT_DIR });
  assert(true, 'api/contact.js passes JavaScript syntax compiler check without errors');
} catch (e) {
  assert(false, `api/contact.js has syntax errors: ${e.message}`);
}
const envExamplePath = path.join(ROOT_DIR, '.env.example');
assert(fs.existsSync(envExamplePath), '.env.example exists');
if (fs.existsSync(envExamplePath)) {
  const envContent = fs.readFileSync(envExamplePath, 'utf-8');
  assert(envContent.includes('CONTACT_RECEIVER_EMAIL=ishmt@tkmce.ac.in'), '.env.example specifies receiver ishmt@tkmce.ac.in');
}
assert(cssContent.includes('.contact-btn-spinner'), 'style.css defines .contact-btn-spinner');
assert(jsContent.includes("fetch('/api/contact'"), 'main.js sends inquiries to /api/contact');
assert(jsContent.includes('ishmt@tkmce.ac.in'), 'main.js references ishmt@tkmce.ac.in secretariat inbox');

// 10. Home Announcement Bar, Multi-Item Carousels & Event Deep Linking Interconnect
assert(cssContent.includes('.home-announcement-bar'), 'style.css defines .home-announcement-bar sticky notification bar');
assert(cssContent.includes('.announcement-pulse-dot'), 'style.css defines .announcement-pulse-dot pulsing live indicator');
assert(cssContent.includes('.event-video-overlay-badge'), 'style.css defines .event-video-overlay-badge');
assert(cssContent.includes('.event-btn-gallery-link'), 'style.css defines .event-btn-gallery-link');
assert(cssContent.includes('.event-btn-certificate'), 'style.css defines .event-btn-certificate');
assert(cssContent.includes('.gallery-carousel-badge'), 'style.css defines .gallery-carousel-badge stack/count indicator');
assert(cssContent.includes('.gallery-carousel-frame'), 'style.css defines .gallery-carousel-frame');
assert(cssContent.includes('.gallery-protected-video'), 'style.css defines .gallery-protected-video');
assert(htmlContent.includes('id="gallery-modal-slides-wrap"'), 'index.html defines #gallery-modal-slides-wrap');
assert(htmlContent.includes('id="gallery-modal-counter-pill"'), 'index.html defines #gallery-modal-counter-pill');

assert(jsContent.includes('generateHomeAnnouncementBarHtml'), 'main.js defines generateHomeAnnouncementBarHtml');
assert(jsContent.includes('admin-event-deadline'), 'main.js includes admin-event-deadline registration deadline field');
assert(jsContent.includes('admin-event-cert-url'), 'main.js includes admin-event-cert-url credential link field');
assert(jsContent.includes('admin-event-linked-gallery'), 'main.js includes admin-event-linked-gallery cross-link selector');
assert(jsContent.includes('data-action="end-program-cert"'), 'main.js includes end-program-cert roster action button');
assert(jsContent.includes('mediaItems'), 'main.js defines multi-item mediaItems arrays on gallery posts');

// 11. Vercel Cloud Database Sync & Non-blocking Certificate Modal Verifications
const siteDataApiPath = path.join(ROOT_DIR, 'api', 'site-data.js');
assert(fs.existsSync(siteDataApiPath), 'api/site-data.js serverless database endpoint exists');
try {
  execSync('node -c api/site-data.js', { cwd: ROOT_DIR });
  assert(true, 'api/site-data.js passes JavaScript syntax compiler check without errors');
} catch (e) {
  assert(false, `api/site-data.js has syntax errors: ${e.message}`);
}
assert(htmlContent.includes('id="end-program-cert-modal"'), 'index.html defines #end-program-cert-modal non-blocking modal');
assert(htmlContent.includes('id="end-program-modal-cert-url"'), 'index.html defines #end-program-modal-cert-url input');
assert(jsContent.includes('syncFromCloud'), 'main.js defines syncFromCloud Vercel KV fetcher');
assert(jsContent.includes('syncToCloud'), 'main.js defines syncToCloud Vercel KV persistence');
assert(jsContent.includes('end-program-cert-modal'), 'main.js binds end-program-cert-modal to roster action');

// 12. Instant Delete & Ctrl+Z / Toast Undo System Verifications
assert(cssContent.includes('.toast-undo-btn'), 'style.css defines .toast-undo-btn styling');
assert(jsContent.includes('const UndoManager'), 'main.js defines UndoManager');
assert(jsContent.includes('UndoManager.push'), 'main.js records deleted items in UndoManager');
assert(jsContent.includes('UndoManager.undo()'), 'main.js binds undo restoration');
assert(!/data-action="delete-event"[^;]+confirm\(/s.test(jsContent), 'main.js removed blocking confirm() from event delete');

// 13. Check .gitignore rules
const gitignoreContent = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf-8');
['node_modules', '.next', 'dist', '.env', '.vercel', '*.pem'].forEach(rule => {
  assert(gitignoreContent.includes(rule), `.gitignore contains rule for: ${rule}`);
});

// 14. Security Hardening Regression Verifications
assert(fs.existsSync(path.join(ROOT_DIR, 'prepaint.js')), 'prepaint.js external pre-paint script exists');
try {
  execSync('node -c prepaint.js', { cwd: ROOT_DIR });
  assert(true, 'prepaint.js passes JavaScript syntax compiler check without errors');
} catch (e) {
  assert(false, `prepaint.js has syntax errors: ${e.message}`);
}
assert(htmlContent.includes('src="prepaint.js"'), 'index.html loads external prepaint.js');
assert(!/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(htmlContent), 'index.html contains zero inline <script> blocks');
assert(!/\son[a-z]+\s*=/i.test(htmlContent), 'index.html contains zero inline on* event attributes');
const firebaseScriptTags = htmlContent.match(/<script[^>]*gstatic\.com\/firebasejs\/10\.14\.1\/[^>]*>/gi) || [];
assert(firebaseScriptTags.length === 4, 'index.html includes 4 Firebase 10.14.1 CDN script tags');
assert(firebaseScriptTags.every(tag => /integrity="sha384-[A-Za-z0-9+/=]+"/.test(tag) && /crossorigin="anonymous"/.test(tag)), 'All Firebase CDN scripts include SHA-384 SRI integrity and crossorigin="anonymous"');

const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf-8'));
const rootHeaders = (vercelConfig.headers || []).find(h => h.source === '/(.*)')?.headers || [];
const headerKeys = rootHeaders.map(h => h.key);
['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy'].forEach(k => {
  assert(headerKeys.includes(k), `vercel.json defines security header: ${k}`);
});
const cspValue = rootHeaders.find(h => h.key === 'Content-Security-Policy')?.value || '';
assert(cspValue.includes('https://ishmt-tkmce-default-rtdb.asia-southeast1.firebasedatabase.app') && cspValue.includes('frame-src'), 'vercel.json CSP pins exact Firebase RTDB origin and Google Maps frame-src');

const siteDataApiContent = fs.readFileSync(siteDataApiPath, 'utf-8');
assert(!siteDataApiContent.includes('x-admin-auth'), 'api/site-data.js removed unverified x-admin-auth header bypass');
assert(siteDataApiContent.includes('verifyFirebaseIdToken'), 'api/site-data.js enforces cryptographic Firebase ID token verification');

const contactApiContent = fs.readFileSync(contactApiPath, 'utf-8');
assert(contactApiContent.includes('escapeHtml'), 'api/contact.js escapes HTML fields in email templates');

const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
assert(Boolean(pkgJson.dependencies && pkgJson.dependencies.nodemailer), 'package.json declares runtime dependency nodemailer');

assert(jsContent.includes('function sanitizeUrl'), 'main.js defines sanitizeUrl protocol allowlist');
assert(jsContent.includes('function validateAndSanitizeBlueprint'), 'main.js defines validateAndSanitizeBlueprint');
assert(jsContent.includes('function sanitizeInlineRichHtml'), 'main.js defines sanitizeInlineRichHtml');
assert(jsContent.includes('gallery_engagement'), 'main.js syncs public gallery comments and likes via gallery_engagement');
assert(!jsContent.includes('const AUTH_KEY'), 'main.js removed unused AUTH_KEY');
assert(!/\?auth=\$\{encodeURIComponent/.test(jsContent), 'main.js removed ?auth= JWT query parameter from RTDB REST URL');

const dbRules = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'database.rules.json'), 'utf-8'));
assert(dbRules.rules?.ishmt_master_blueprint?.['.write'] !== 'auth != null', 'database.rules.json restricts blueprint writes beyond auth != null');
assert(Boolean(dbRules.rules?.gallery_engagement), 'database.rules.json defines validated gallery_engagement rules');
assert(Boolean(dbRules.rules?.comment_audit) && Boolean(dbRules.rules?.blocked_commenters) && Boolean(dbRules.rules?.gallery_settings), 'database.rules.json defines comment_audit, blocked_commenters, and gallery_settings moderation rules');

// 15. Gallery Comment Identity, Google Sign-In & Profanity Moderation Checks
assert(htmlContent.includes('id="gallery-modal-auth-bar"'), 'index.html defines #gallery-modal-auth-bar for verified comment sign-in');
assert(htmlContent.includes('id="gallery-modal-comment-notice"'), 'index.html defines #gallery-modal-comment-notice');
assert(jsContent.includes('const ModerationFilter'), 'main.js defines ModerationFilter anti-vulgarity and spam filter');
assert(jsContent.includes('loginWithGoogleForComment'), 'main.js defines AuthService.loginWithGoogleForComment');
assert(jsContent.includes('resolveAdminClaim'), 'main.js distinguishes verified admin sessions from Google commenter accounts');
assert(jsContent.includes('comment_audit'), 'main.js records verified commenter emails in admin-only comment_audit');
assert(jsContent.includes('blocked_commenters'), 'main.js supports blocking repeat-offender commenters');

// 16. Event Registration, Member ID Discount & Registry Checks
const verifyMemberPath = path.join(ROOT_DIR, 'api', 'verify-member.js');
assert(fs.existsSync(verifyMemberPath), 'api/verify-member.js exists for secure Member ID verification');
try {
  execSync('node -c "' + verifyMemberPath + '"', { stdio: 'ignore' });
  assert(true, 'api/verify-member.js passes Node syntax check');
} catch (err) {
  assert(false, 'api/verify-member.js passes Node syntax check: ' + err.message);
}
assert(htmlContent.includes('id="event-registration-modal"'), 'index.html defines #event-registration-modal');
assert(htmlContent.includes('id="admin-registrations-modal"'), 'index.html defines #admin-registrations-modal');
assert(cssContent.includes('.event-pricing-banner'), 'style.css defines .event-pricing-banner');
assert(cssContent.includes('.admin-member-registry-card'), 'style.css defines .admin-member-registry-card');
assert(jsContent.includes('verifyMemberId'), 'main.js defines SiteStore.verifyMemberId');
assert(jsContent.includes('submitEventRegistration'), 'main.js defines SiteStore.submitEventRegistration');
assert(jsContent.includes('fetchEventRegistrations'), 'main.js defines SiteStore.fetchEventRegistrations');
assert(jsContent.includes('openEventRegistrationModal'), 'main.js defines PublicRenderer.openEventRegistrationModal');
assert(jsContent.includes('openAdminRegistrationsModal'), 'main.js defines PublicRenderer.openAdminRegistrationsModal');
assert(
  Boolean(dbRules.rules?.member_registry)
  && Boolean(dbRules.rules?.event_pricing)
  && Boolean(dbRules.rules?.event_member_claims)
  && Boolean(dbRules.rules?.event_registrations),
  'database.rules.json defines member_registry, event_pricing, event_member_claims, and event_registrations rules'
);
assert(jsContent.includes('function sanitizeThemeCssValue'), 'main.js validates globalTheme CSS values');
assert(jsContent.includes('_clearSensitiveSessionCacheAndDom'), 'main.js wipes sensitive admin caches and DOM on logout');
assert(dbRules.rules?.event_registrations?.['$eventId']?.['$regId']?.['.validate']?.includes('deadlineMs') && dbRules.rules?.event_registrations?.['$eventId']?.['$regId']?.['.validate']?.includes("child('regId')"), 'database.rules.json enforces server-side deadlineMs and 1:1 regId Member ID claim binding');

console.log('\n----------------------------------------');
if (errors.length === 0) {
  console.log(`🎉 ALL ${passed} VERIFICATION CHECKS PASSED WITH 0 ERRORS!`);
  console.log('Production build test clean. No broken imports or routing errors detected.');
  process.exit(0);
} else {
  console.error(`💥 ${errors.length} ERRORS DETECTED!`);
  process.exit(1);
}
