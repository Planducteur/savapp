# Security Summary

**Reviewed Files**: 42
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| One-Time Admin Setup | `server/controllers/AuthController.ts` | 119 | The initial admin creation endpoint could be called repeatedly without signing in, allowing an unauthenticated caller to add a new administrator account after setup. | High | Fixed | Checked the existing user count in the database and blocked bootstrap requests with HTTP 403 once any user exists unless an active administrator is signed in. |
| Passkey Sign-In Bypass | `server/controllers/AuthController.ts` | 374 | Passkey login trusted a bare `userId` parameter without checking a signed hardware challenge or cryptographic WebAuthn signature. | High | Fixed | Added single-use server challenges (`GET /api/v1/auth/passkey-challenge`), authenticated SPKI key registration, and ECDSA `sha256` signature + RP ID + user-present checks on `POST /api/v1/auth/passkey-login`. |
| Unauthenticated Database Reads & Connection Hijack | `server/controllers/DatabaseController.ts` | 87 | Database connection, schema initialization, connection testing, and data read endpoints (`pull`, `tickets`, `clients`, `inventory`) lacked sign-in and administrator role checks. | High | Fixed | Enforced authenticated session and `admin` role checks plus CSRF validation on database management routes, and required authentication on data read endpoints whenever users exist. |
| Database Host SSRF | `server/classes/DatabaseManager.ts` | 79 | User-supplied database hosts and ports could target cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`) or unspecified addresses (`0.0.0.0`, `::`). | High | Fixed | Added `validateDbTargetHost` before parsing and opening connections to block link-local, metadata, and unspecified hostnames as well as out-of-range ports. |
| Unverified PHP Token Signature | `api/index.php` & `classes/savappCore.php` | 85 | The PHP API mirror decoded Bearer token payloads without checking the HMAC signature, and read routes (`clients`, `tickets`, `invoices`, `inventory`) did not enforce sign-in. | High | Fixed | Added `savapp_verify_bearer_token` using timing-safe HMAC-SHA256 verification against `_savapp_SECRET_` / `SESSION_SECRET`, and required valid authentication on protected PHP routes. |
| PHP Database Host SSRF & Installer Origin Check | `install/index.php` & `public/savapp_api.php` | 60 | The PHP installer accepted cross-origin POST forms without checking the `Origin` header, did not generate an API signing secret, and allowed arbitrary DB host targets. | High | Fixed | Verified same-host `Origin` headers on installer submissions, generated a random `_savapp_SECRET_` entry during install, and enforced `savapp_validate_db_host` across PHP connection helpers. |
| Unsanitized Unlock Pattern SVG | `src/components/TicketDetailModal.tsx` & `src/components/ThermalReceiptModal.tsx` | 663 | Stored SVG markup (`unlockPatternSvg`) was injected directly into the DOM via raw HTML rendering, enabling script execution if a tampered ticket record contained malicious markup. | High | Fixed | Replaced raw HTML injection with a declarative `<PatternPreviewSvg />` React component that renders strictly validated node indices (`0`–`8`) as pure JSX SVG elements. |
| Raw QR SVG Injection & Print Title Escaping | `src/components/QrCodeSvg.tsx`, `src/components/DevisSignatureModal.tsx`, `src/components/TiimeInvoiceModal.tsx` | 24 | QR codes were injected as raw SVG HTML strings and ticket/invoice identifiers were interpolated unescaped into print `<title>` tags. | Medium | Fixed | Switched QR rendering to safe `QRCode.toDataURL` image elements and HTML-escaped dynamic code strings inside print frame headers. |
| Browser Session Token Storage | `src/services/httpClient.ts` & `src/services/api.ts` | 35 | Authentication and CSRF tokens were saved in `localStorage`, exposing session credentials to any script running on the origin. | Medium | Fixed | Kept auth and CSRF tokens strictly in JavaScript memory and cleared any legacy browser storage keys on startup and sign-out. |
| Unauthenticated ZIP Inspection | `server/controllers/ModulesProjectController.ts` | 495 | ZIP archive inspection routes for modules and project packages lacked authentication and administrator checks. | Medium | Fixed | Applied `requireAuthIfDbUsersExistOptional`, `requireRole(['admin'])`, and `requireCsrfToken` guards to both `inspect-zip` routes. |
| Plaintext Temp Session Secret & Partitioned Cookie | `server/config/constants.ts` & `server/classes/SecurityGuard.ts` | 51 | Session signing secrets fell back to a file in the system temp directory, and the CSRF subject cookie lacked `partitioned` support inside HTTPS preview frames. | Low | Fixed | Loaded `SESSION_SECRET` from `process.env` with an in-memory random fallback (and documented `SESSION_SECRET` in `.env.example`), and enabled `partitioned: true` on HTTPS CSRF cookies. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| SQL Injection Prevention | `server/classes/DatabaseManager.ts` & `api/index.php` | All database reads and writes use parameterized placeholders (`?` / `$1`) and strict table-prefix regex allowlists (`^[a-zA-Z0-9_]{1,20}$`). |
| ZIP Archive Extraction (Zip-Slip & Zip Bomb) | `server/classes/ZipUtils.ts` & `classes/savappCore.php` | Enforces canonical destination containment checks, skips symlinks and hidden dotfiles/secrets, caps entry counts and decompressed byte totals, and isolates uploads inside `/var/uploads/` before moving into `/modules/`. |
| Sensitive Path Blocking & Security Headers | `.htaccess` & `server/classes/SecurityGuard.ts` | Blocks direct HTTP access to `/config/`, `/var/`, `/server/`, `/classes/`, `/install/sql/`, `.env*`, `.git`, and lockfiles (`403 Forbidden`), and sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`. |
| Password Hashing & Rate Limiting | `server/classes/SecurityGuard.ts` | Hashes user passwords using salted `scrypt` verified with `crypto.timingSafeEqual`, and enforces sliding-window IP rate limits on authentication and public tracking endpoints. |
| Public Tracking Data Minimization | `server/controllers/PublicController.ts` | Public repair status lookups (`?track=CODE`) mask customer surnames to initials and filter out internal technician notes before returning JSON. |
| Outbound Company Search URL | `server/controllers/PublicController.ts` | Queries only the fixed upstream endpoint `https://recherche-entreprises.api.gouv.fr/search` with URL-encoded query parameters, preventing user-controlled URL fetching. |
| Dependency Security | `package.json` & `bun.lock` | Package audit (`bun audit` across 318 packages) reported zero known vulnerabilities. |

## PoC Verification

### 1. Post-Setup Admin Bootstrap Takeover

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Setup Lock / Privilege Escalation |
| Impact | High |
| Affected File | `server/controllers/AuthController.ts:119` |
| Test Scenario | `POST /api/v1/auth/bootstrap` with attacker email/password sent without an admin Bearer token after an administrator account already exists |

#### How It Was Fixed
Added a pre-insert database check counting rows in `${p}users` before creating an admin user, rejecting requests with `403 BOOTSTRAP_LOCKED` unless the caller supplies a valid signed-in administrator token.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/v1/auth/bootstrap` enters handler after passing rate limit and CSRF checks (`server/controllers/AuthController.ts:99`). | Request enters handler |
| 2 | Handler queries `SELECT COUNT(*) as cnt FROM ...users` (`server/controllers/AuthController.ts:119`). When `existingUsersCount > 0`, it inspects the `Authorization: Bearer` header (`lines 122–125`). | Existing admin detected; caller is unauthenticated |
| 3 | Missing or non-admin caller triggers `res.status(403).json({ code: 'BOOTSTRAP_LOCKED', ... })` and logs a `BOOTSTRAP_BLOCKED` security event (`lines 126–138`). | **Blocked Safely (HTTP 403)** |

#### Conclusion
**Fix Verified** - Once the first user is registered, anonymous callers can no longer create administrator accounts or overwrite shop settings through the bootstrap endpoint.

---

### 2. Passwordless Passkey Login Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Cryptographic Authentication Check |
| Impact | High |
| Affected File | `server/controllers/AuthController.ts:374` |
| Test Scenario | `POST /api/v1/auth/passkey-login` with `{ "userId": "usr_admin_1" }` and no WebAuthn FIDO2 signature payload |

#### How It Was Fixed
Replaced bare `userId` trust with a full FIDO2 challenge-response flow backed by single-use server challenges (`issuedPasskeyChallenges`), stored SPKI public keys, and Node `crypto.verify('sha256', ...)` verification.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request `{ "userId": "usr_admin_1" }` with CSRF token reaches `POST /api/v1/auth/passkey-login` (`server/controllers/AuthController.ts:362`). | Request enters handler |
| 2 | `verifyPasskeyChallenge(challengeToken)` consumes and validates the single-use nonce (`line 374`), and checks presence of `credentialId`, `clientDataJSON`, `authenticatorData`, and `signature` (`line 375`). | Assertion fields missing |
| 3 | Live verification against `http://localhost:3000/api/v1/auth/passkey-login` returned `401 PASSKEY_ASSERTION_REQUIRED`; forged signatures also fail `crypto.timingSafeEqual` RP-hash check (`line 422`) and `crypto.verify` (`line 434`). | **Blocked Safely (HTTP 401)** |

#### Conclusion
**Fix Verified** - Signing in with a passkey now strictly requires a valid single-use server challenge signed by a registered hardware authenticator's private key.

---

### 3. Unauthenticated Database Operations & Cloud Metadata SSRF

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Access Control & Server-Side Request Forgery |
| Impact | High |
| Affected File | `server/classes/DatabaseManager.ts:79` & `server/controllers/DatabaseController.ts:87` |
| Test Scenario | `POST /api/v1/database/test-connection` targeting `host: "169.254.169.254"` without an admin session, or by an authenticated admin |

#### How It Was Fixed
Protected database configuration, schema, connection-testing, and data-listing routes with session authentication, `admin` role checks, and CSRF tokens, and added `validateDbTargetHost` before any database socket is opened.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/v1/database/test-connection` with `{ host: "169.254.169.254" }` hits `requireAuthIfDbUsersExistOptional` (`server/controllers/DatabaseController.ts:87`). | Unauthenticated caller rejected (`401 AUTH_REQUIRED`, verified live on port 3000) |
| 2 | Even during initial setup (zero DB users) or for a signed-in admin, `resolveDbParams` (`DatabaseManager.ts:127`) and `openConnection` (`DatabaseManager.ts:287`) invoke `validateDbTargetHost(host, port)`. | Host inspected before socket connect |
| 3 | `validateDbTargetHost` (`DatabaseManager.ts:79–106`) matches `169.254.169.254` / `169.254.*` / `metadata.google.internal` / `0.0.0.0` and throws before any MySQL/PostgreSQL driver call executes (`HTTP 400`). | **Blocked Safely (HTTP 401 / 400)** |

#### Conclusion
**Fix Verified** - Neither unauthenticated users nor misconfigured admin payloads can use database endpoints to reach cloud metadata IPs or exfiltrate stored customer records.

---

### 4. PHP Mirror Unverified Token & Installer Cross-Origin Protection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unverified Signature Trust & Cross-Origin State Change |
| Impact | High |
| Affected File | `classes/savappCore.php:192`, `api/index.php:85`, `install/index.php:60` |
| Test Scenario | `GET /api/index.php?action=clients` using a forged unsigned/tampered Bearer token, or `POST /install/index.php` from an external origin |

#### How It Was Fixed
Added HMAC-SHA256 verification (`savapp_verify_bearer_token`) in `savappCore.php` checked by `api/index.php` on all protected read/write routes, plus same-host `Origin` validation and `savapp_validate_db_host` in `install/index.php` and `public/savapp_api.php`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Forged `Authorization: Bearer <header>.<tamperedPayload>.<badSig>` reaches `api/index.php:85`. | Enters auth check |
| 2 | `savapp_verify_bearer_token($rootDir, $token)` (`classes/savappCore.php:192–220`) recomputes HMAC-SHA256 against `_savapp_SECRET_` / `SESSION_SECRET` and compares with `hash_equals`. | Signature mismatch returns `null` |
| 3 | `api/index.php` denies access to `clients`, `tickets`, `invoices`, `inventory`, `test`, and `init_tables` with `401 AUTH_REQUIRED`; cross-origin installer POSTs return `403` at `install/index.php:61`. | **Blocked Safely (HTTP 401 / 403)** |

#### Conclusion
**Fix Verified** - Forged tokens cannot access customer/ticket records via the PHP backend, and external sites cannot trigger installer actions.

---

### 5. Stored XSS via Pattern SVG & Browser Token Exposure

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized HTML Rendering & Persistent Token Storage |
| Impact | High |
| Affected File | `src/components/TicketDetailModal.tsx:663`, `src/components/ThermalReceiptModal.tsx:302`, `src/services/httpClient.ts:35` |
| Test Scenario | Ticket record containing `unlockPatternSvg: "<svg onload=alert(1)>"` rendered in ticket details or thermal receipt, or malicious script reading `localStorage` |

#### How It Was Fixed
Removed all `dangerouslySetInnerHTML` SVG rendering across ticket modals, receipts, and QR components in favor of pure declarative React SVG/data-URI elements, escaped dynamic values in print `<title>` strings, and moved auth/CSRF tokens strictly into in-memory fields.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Ticket payload containing malicious HTML inside `device.unlockPatternSvg` is loaded by `TicketDetailModal.tsx` or `ThermalReceiptModal.tsx`. | Raw string ignored by UI |
| 2 | `<PatternPreviewSvg sequence={ticket.device.unlockPatternSequence} />` (`src/components/PatternPreviewSvg.tsx:26`) filters only numeric grid indices `0`–`8` and renders native `<circle>` and `<line>` JSX nodes. | Script tags or event handlers cannot enter the DOM |
| 3 | `httpClient` (`src/services/httpClient.ts:35`) stores tokens only on class properties (`this.authToken`, `this.csrfToken`) and removes legacy `localStorage` keys on startup (`line 23`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Stored ticket markup cannot execute scripts in the browser, and session tokens are no longer exposed in `localStorage`.
