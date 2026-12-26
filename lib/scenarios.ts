// The test methodology: every scenario a full assessment should cover.
// Which scenarios the scanner automates is decided by lib/scanner/checks.ts
// (CHECKS[].scenarios) and lib/scanner/tools.ts, not here; everything else is
// a manual checklist item, and `tool` is the recommended manual tool.

export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export const SEVERITIES: readonly Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

export type Scenario = {
  code: string;
  title: string;
  category: string;
  tool: string;
  description: string;
  /** Typical worst-case severity when the issue is present. */
  severity: Severity;
};

export const SCENARIO_CATEGORIES = [
  'Input Handling',
  'Configuration',
  'Server Security',
  'Infrastructure',
  'Automated Scanning',
  'OTP',
  'OTP & Password',
  'Forget Password',
  'Sign-In / Sign-Up',
  'Userprofile / Details / IDOR',
  'Session',
  'JWT Attacks',
  'Service Request',
  'Cryptography / Secret Key',
  'Financial Logic',
  'Admin Panel',
  'Application Logic',
  'Client-Side',
  'Compliance (FATA)',
  'Rate Limiting',
  'Critical',
  'Information Gathering',
  'Identity Management',
  'Error Handling',
  'Business Logic',
] as const;

export const SCENARIOS: readonly Scenario[] = [
  // Input Handling
  { code: 'SCN-001', title: 'Code Injection', category: 'Input Handling', tool: 'Nuclei templates', description: 'Test for server-side code injection via user-controlled input that reaches an interpreter.', severity: 'critical' },
  { code: 'SCN-008', title: 'Invalid Date Fuzzing', category: 'Input Handling', tool: 'Internal fuzz payload set', description: 'Fuzz date fields with malformed, out-of-range, and edge-case values.', severity: 'medium' },
  { code: 'SCN-009', title: 'Reliance on Client-Side Validation', category: 'Input Handling', tool: 'Manual API request vs UI bypass', description: 'Compare direct API requests against UI validation to find bypasses.', severity: 'high' },
  { code: 'SCN-010', title: 'SQL Injection (User-Agent / params)', category: 'Input Handling', tool: 'sqlmap (headers mode)', description: 'Test for SQL injection via User-Agent and parameter injection points.', severity: 'critical' },
  { code: 'SCN-011', title: 'OS Command Injection', category: 'Input Handling', tool: 'Nuclei / Commix', description: 'Test for OS command injection through user input.', severity: 'critical' },
  { code: 'SCN-012', title: 'Fuzz with Array []', category: 'Input Handling', tool: 'Internal fuzz payload set', description: 'Send array parameters to test parameter pollution and type confusion.', severity: 'medium' },
  { code: 'SCN-019', title: 'XSS (Reflected / Stored / DOM)', category: 'Input Handling', tool: 'ZAP Active Scan + headless browser', description: 'Test for cross-site scripting across reflected, stored, and DOM vectors.', severity: 'high' },
  { code: 'SCN-020', title: 'Path Traversal / LFI-RFI', category: 'Input Handling', tool: 'Nuclei templates', description: 'Test for local/remote file inclusion and path traversal.', severity: 'critical' },
  { code: 'SCN-021', title: 'CSRF', category: 'Input Handling', tool: 'ZAP + manual CSRF token check', description: 'Check for cross-site request forgery protections on state-changing endpoints.', severity: 'high' },
  { code: 'SCN-023', title: 'SSRF', category: 'Input Handling', tool: 'Nuclei + OOB callback (Interactsh)', description: 'Test for server-side request forgery with out-of-band callbacks.', severity: 'critical' },
  { code: 'SCN-070', title: 'Bruteforce with Array []', category: 'Input Handling', tool: 'Internal fuzz payload set', description: 'Test bruteforce resistance with array-based parameter fuzzing.', severity: 'medium' },
  { code: 'SCN-071', title: 'Fuzz Numbers as Strings', category: 'Input Handling', tool: 'Internal fuzz payload set', description: 'Send numeric payloads as strings to test type coercion handling.', severity: 'low' },
  { code: 'SCN-076', title: 'HTML Tag Injection', category: 'Input Handling', tool: 'Internal fuzz payload set', description: 'Inject HTML tags to test for markup injection and content spoofing.', severity: 'medium' },

  // Configuration
  { code: 'SCN-002', title: 'Directory Listing', category: 'Configuration', tool: 'httpx + wordlist', description: 'Check for exposed directory listings on web paths.', severity: 'medium' },
  { code: 'SCN-003', title: 'Sensitive / Backup Files', category: 'Configuration', tool: 'Nuclei exposure templates', description: 'Scan for exposed backup, config, and sensitive files.', severity: 'high' },

  // Server Security
  { code: 'SCN-004', title: 'Security Flag (Cookie Flags)', category: 'Server Security', tool: 'Internal header parser', description: 'Check cookies for HttpOnly, Secure, and SameSite flags.', severity: 'medium' },
  { code: 'SCN-005', title: 'Security Headers', category: 'Server Security', tool: 'Mozilla Observatory API', description: 'Evaluate security headers (CSP, HSTS, X-Frame-Options, etc.).', severity: 'medium' },
  { code: 'SCN-006', title: 'Server Info in Response', category: 'Server Security', tool: 'Internal header parser', description: 'Check for server version disclosure in HTTP headers.', severity: 'low' },
  { code: 'SCN-007', title: 'Vulnerable JS Libraries', category: 'Server Security', tool: 'Retire.js', description: 'Detect outdated or vulnerable JavaScript libraries.', severity: 'medium' },
  { code: 'SCN-015', title: 'Change Request (Method Tamper)', category: 'Server Security', tool: 'Manual Burp/Repeater per endpoint', description: 'Test HTTP method tampering on each endpoint.', severity: 'medium' },
  { code: 'SCN-102', title: 'CORS Misconfiguration', category: 'Server Security', tool: 'Origin reflection test', description: 'Check whether the server reflects arbitrary or null origins in Access-Control-Allow-Origin, especially with credentials.', severity: 'high' },
  { code: 'SCN-103', title: 'Known Vulnerabilities in Server Software', category: 'Server Security', tool: 'Banner version match (CVE list)', description: 'Read the web-server/runtime version from response banners and flag versions with documented CVEs. Banner-based, so confirm the module/config and exploit manually.', severity: 'high' },
  { code: 'SCN-104', title: 'Debug / Development Mode in Production', category: 'Server Security', tool: 'Framework debug probes', description: 'Detect applications served with debug consoles, development servers, or framework debug mode enabled in production (Werkzeug, Django DEBUG, Laravel Ignition, Symfony profiler, Vite/Next dev), which expose source, config and often remote code execution.', severity: 'high' },

  // Infrastructure
  { code: 'SCN-013', title: 'Find IP Behind CDN', category: 'Infrastructure', tool: 'crt.sh, DNS history, Censys', description: 'Discover origin IP behind CDN/WAF.', severity: 'medium' },
  { code: 'SCN-014', title: 'robots.txt', category: 'Infrastructure', tool: 'httpx fetch', description: 'Fetch and analyze robots.txt for hidden paths.', severity: 'low' },
  { code: 'SCN-018', title: 'Captcha Bypass', category: 'Infrastructure', tool: 'Manual — implementation-specific', description: 'Test captcha bypass — highly dependent on captcha implementation.', severity: 'high' },

  // Automated Scanning
  { code: 'SCN-016', title: 'Nuclei Full Scan', category: 'Automated Scanning', tool: 'Nuclei full template set', description: 'Run Nuclei with the complete community + custom template set.', severity: 'high' },
  { code: 'SCN-017', title: 'Nmap / Open Ports', category: 'Automated Scanning', tool: 'Nmap wrapper', description: 'Scan for open ports and services with Nmap.', severity: 'medium' },

  // OTP
  { code: 'SCN-024', title: 'OTP Expiration Time', category: 'OTP', tool: 'Timing test — requires test number', description: 'Verify OTP expiration is short enough (typically 2-5 minutes).', severity: 'high' },
  { code: 'SCN-025', title: 'Short OTP (< 6 chars)', category: 'OTP', tool: 'Response inspection — requires test account', description: 'Check if OTP length is at least 6 characters.', severity: 'medium' },
  { code: 'SCN-026', title: 'SMS Bombing', category: 'OTP', tool: 'Manual, limited — risk to SMS service', description: 'Test OTP resend rate limiting to prevent SMS bombing. Manual due to risk.', severity: 'high' },
  { code: 'SCN-027', title: 'ReUse OTP', category: 'OTP', tool: 'Requires test account', description: 'Verify OTP cannot be reused after successful authentication.', severity: 'high' },

  // OTP & Password
  { code: 'SCN-028', title: 'Bruteforce (No Rate Limit)', category: 'OTP & Password', tool: 'Internal script with controlled throttle', description: 'Test for rate limiting on authentication endpoints.', severity: 'high' },

  // Forget Password
  { code: 'SCN-029', title: 'Tamper Reset Request', category: 'Forget Password', tool: 'Burp Repeater manual', description: 'Tamper password reset request parameters for account takeover.', severity: 'critical' },
  { code: 'SCN-030', title: 'Data Leak / ATO Check', category: 'Forget Password', tool: 'Manual, sensitive', description: 'Check if password reset leaks account info or enables account takeover.', severity: 'critical' },

  // Sign-In / Sign-Up
  { code: 'SCN-031', title: 'SQL / NoSQL Injection (Sign-in)', category: 'Sign-In / Sign-Up', tool: 'sqlmap + NoSQLMap', description: 'Test login endpoints for SQL and NoSQL injection.', severity: 'critical' },
  { code: 'SCN-032', title: 'Sign-Up SQL Injection', category: 'Sign-In / Sign-Up', tool: 'sqlmap', description: 'Test registration endpoints for SQL injection.', severity: 'critical' },

  // Userprofile / Details / IDOR
  { code: 'SCN-033', title: 'User Enumeration', category: 'Userprofile / Details / IDOR', tool: 'Fuzz + response diff', description: 'Enumerate valid users via response differences.', severity: 'medium' },
  { code: 'SCN-034', title: 'Tamper ID', category: 'Userprofile / Details / IDOR', tool: 'Requires two test accounts', description: 'Tamper object IDs to access other users data.', severity: 'high' },
  { code: 'SCN-035', title: 'IDOR — GET Other Users', category: 'Userprofile / Details / IDOR', tool: 'Requires two test accounts', description: 'Test IDOR by accessing other users resources via GET.', severity: 'high' },
  { code: 'SCN-036', title: 'Bypass Paid Restrictions', category: 'Userprofile / Details / IDOR', tool: 'Manual, business-logic-specific', description: 'Attempt to bypass paid/premium feature restrictions.', severity: 'high' },

  // Session
  { code: 'SCN-037', title: 'Token Prediction', category: 'Session', tool: 'Statistical analysis of token samples', description: 'Analyze session tokens for predictability.', severity: 'high' },
  { code: 'SCN-038', title: 'Decode Cookie', category: 'Session', tool: 'Internal decoder (base64/JWT)', description: 'Decode session cookies to check for sensitive data exposure.', severity: 'medium' },
  { code: 'SCN-039', title: 'Token Meaning', category: 'Session', tool: 'Manual inspection', description: 'Inspect token contents for meaningful/predictable data.', severity: 'medium' },
  { code: 'SCN-040', title: 'Session Expiry After Actions', category: 'Session', tool: 'Manual per-action scenario', description: 'Verify session expiry after sensitive operations.', severity: 'medium' },

  // JWT Attacks
  { code: 'SCN-041', title: 'No Signature', category: 'JWT Attacks', tool: 'jwt_tool', description: 'Test if JWT with alg:none is accepted.', severity: 'critical' },
  { code: 'SCN-042', title: 'Signature Failure Test', category: 'JWT Attacks', tool: 'jwt_tool', description: 'Test if invalid JWT signatures are rejected.', severity: 'critical' },
  { code: 'SCN-043', title: 'Brute Force Common Keys', category: 'JWT Attacks', tool: 'jwt_tool + wordlist', description: 'Brute force JWT signing key with common/weak keys.', severity: 'high' },
  { code: 'SCN-044', title: 'JWK Header Attack', category: 'JWT Attacks', tool: 'jwt_tool', description: 'Test JWK header injection attack.', severity: 'critical' },
  { code: 'SCN-045', title: 'KID Header Attack', category: 'JWT Attacks', tool: 'jwt_tool', description: 'Test KID header path traversal / injection attack.', severity: 'critical' },
  { code: 'SCN-046', title: 'JKU Header Attack', category: 'JWT Attacks', tool: 'jwt_tool', description: 'Test JKU header URL injection attack.', severity: 'critical' },

  // Service Request
  { code: 'SCN-047', title: 'XSS in Service Request', category: 'Service Request', tool: 'ZAP Active Scan', description: 'Test service request forms for XSS.', severity: 'high' },
  { code: 'SCN-048', title: 'SQL Injection in Service Request', category: 'Service Request', tool: 'sqlmap', description: 'Test service request parameters for SQL injection.', severity: 'critical' },

  // Cryptography / Secret Key
  { code: 'SCN-050', title: 'SSL / TLS Config', category: 'Cryptography / Secret Key', tool: 'testssl.sh', description: 'Evaluate SSL/TLS configuration for weak ciphers and protocols.', severity: 'high' },
  { code: 'SCN-051', title: 'Secret Key in JS File', category: 'Cryptography / Secret Key', tool: 'TruffleHog / regex scanner', description: 'Scan JavaScript bundles for embedded secrets/API keys.', severity: 'critical' },
  { code: 'SCN-052', title: 'Secret Key in Response', category: 'Cryptography / Secret Key', tool: 'Regex scanner on response body', description: 'Scan HTTP response bodies for leaked secrets.', severity: 'critical' },

  // Financial Logic
  { code: 'SCN-053', title: 'Charge Account IDOR', category: 'Financial Logic', tool: 'Requires two test accounts', description: 'Test if user can charge/wrong account via IDOR on financial endpoints.', severity: 'critical' },
  { code: 'SCN-054', title: 'Race Condition (Financial)', category: 'Financial Logic', tool: 'Staging only — concurrent request script', description: 'Test race conditions on financial operations. Staging only with manual verification.', severity: 'critical' },
  { code: 'SCN-055', title: 'Double Spending', category: 'Financial Logic', tool: 'Staging only', description: 'Test for double-spending vulnerabilities. Staging environment only.', severity: 'critical' },
  { code: 'SCN-056', title: 'Change Order ID', category: 'Financial Logic', tool: 'Requires two test accounts', description: 'Tamper order IDs to manipulate transactions.', severity: 'critical' },
  { code: 'SCN-057', title: 'Pay Lower Than Real Cost', category: 'Financial Logic', tool: 'Staging only — amount tampering', description: 'Manipulate payment amount in request to pay less. Staging only.', severity: 'critical' },
  { code: 'SCN-058', title: 'Open Redirect (Info Leak)', category: 'Financial Logic', tool: 'Nuclei redirect templates', description: 'Test for open redirect that could leak data to external sites.', severity: 'medium' },

  // Admin Panel
  { code: 'SCN-064', title: 'Find Admin Panel', category: 'Admin Panel', tool: 'Wordlist + httpx', description: 'Discover admin panel locations via wordlist enumeration.', severity: 'high' },
  { code: 'SCN-065', title: 'Register on Admin Panel', category: 'Admin Panel', tool: 'Manual, sensitive', description: 'Test if admin panel registration is exposed. Manual due to sensitivity.', severity: 'critical' },

  // Application Logic
  { code: 'SCN-066', title: 'IDOR (Application Logic)', category: 'Application Logic', tool: 'Requires two test accounts', description: 'Test IDOR across application functionality.', severity: 'high' },
  { code: 'SCN-067', title: 'Client-Side Validation Bypass', category: 'Application Logic', tool: 'Manual comparison', description: 'Bypass client-side validation via direct API requests.', severity: 'high' },

  // Client-Side
  { code: 'SCN-068', title: 'Browser Cache', category: 'Client-Side', tool: 'Header parser (Cache-Control)', description: 'Check Cache-Control headers to prevent caching of sensitive data.', severity: 'medium' },
  { code: 'SCN-069', title: 'Insecure Client-Side Storage', category: 'Client-Side', tool: 'Headless browser + storage inspector', description: 'Inspect localStorage/sessionStorage for sensitive data.', severity: 'medium' },

  // Compliance (FATA)
  { code: 'SCN-072', title: 'Profile-Uniqueness & Deposit Verification', category: 'Compliance (FATA)', tool: 'Manual checklist', description: 'Verify profile uniqueness and deposit-to-profile binding (FATA requirement).', severity: 'high' },
  { code: 'SCN-073', title: 'Login Logging (IP + Time)', category: 'Compliance (FATA)', tool: 'Manual checklist', description: 'Verify logins are logged with IP and timestamp (FATA requirement).', severity: 'medium' },
  { code: 'SCN-074', title: '6-Month Log Retention (Forensic)', category: 'Compliance (FATA)', tool: 'Manual checklist', description: 'Verify logs are retained for at least 6 months for forensic purposes.', severity: 'medium' },
  { code: 'SCN-075', title: 'API Access Restriction (Iran-only B2B)', category: 'Compliance (FATA)', tool: 'Test from VPN/proxy outside Iran', description: 'Verify API access is restricted to Iranian IPs for B2B endpoints.', severity: 'high' },

  // Rate Limiting
  { code: 'SCN-077', title: 'Rate Limit Active?', category: 'Rate Limiting', tool: 'Internal burst request script', description: 'Verify rate limiting is active on critical endpoints.', severity: 'medium' },
  { code: 'SCN-078', title: 'Bypass via Path Case Change', category: 'Rate Limiting', tool: 'Internal script', description: 'Attempt rate-limit bypass by changing path case.', severity: 'medium' },
  { code: 'SCN-079', title: 'Bypass via Trailing Slash', category: 'Rate Limiting', tool: 'Internal script', description: 'Attempt rate-limit bypass by adding trailing slashes.', severity: 'medium' },
  { code: 'SCN-080', title: 'Bypass via Added Header', category: 'Rate Limiting', tool: 'Internal script', description: 'Attempt rate-limit bypass by adding extra headers.', severity: 'medium' },
  { code: 'SCN-081', title: 'Bypass via Duplicate Header', category: 'Rate Limiting', tool: 'Internal script', description: 'Attempt rate-limit bypass via duplicate headers.', severity: 'medium' },
  { code: 'SCN-082', title: 'Bypass via Origin Header', category: 'Rate Limiting', tool: 'Internal script', description: 'Attempt rate-limit bypass by manipulating Origin header.', severity: 'medium' },
  { code: 'SCN-083', title: 'Bypass via IP Rotation', category: 'Rate Limiting', tool: 'Manual/limited — high legal risk', description: 'Test rate-limit bypass with multiple IPs. Manual due to legal risk.', severity: 'high' },
  { code: 'SCN-084', title: 'Bypass via Null Byte (%00)', category: 'Rate Limiting', tool: 'Internal script', description: 'Attempt rate-limit bypass via null byte injection in path.', severity: 'medium' },
  { code: 'SCN-085', title: 'Bypass via Race Condition', category: 'Rate Limiting', tool: 'Concurrent request script + manual review', description: 'Attempt rate-limit bypass via concurrent/raced requests.', severity: 'high' },

  // Critical
  { code: 'SCN-086', title: 'Submit Request as Admin', category: 'Critical', tool: 'Manual, highly sensitive', description: 'Test if regular user can submit requests on behalf of admin. Very sensitive.', severity: 'critical' },

  // Information Gathering
  { code: 'SCN-087', title: 'Fingerprint Backend Framework', category: 'Information Gathering', tool: 'Wappalyzer / whatweb', description: 'Identify backend framework and technologies.', severity: 'info' },

  // Identity Management
  { code: 'SCN-088', title: 'Response with Valid Credentials', category: 'Identity Management', tool: 'Internal response diff', description: 'Analyze response behavior with valid username + password.', severity: 'medium' },
  { code: 'SCN-089', title: 'Valid Username + Invalid Password', category: 'Identity Management', tool: 'Internal response diff', description: 'Check for user enumeration via response differences.', severity: 'medium' },
  { code: 'SCN-090', title: 'Invalid Username + Invalid Password', category: 'Identity Management', tool: 'Internal response diff', description: 'Establish baseline response for invalid credentials.', severity: 'medium' },
  { code: 'SCN-091', title: 'Response Uniformity (Enumeration)', category: 'Identity Management', tool: 'Internal response diff', description: 'Verify uniform responses to prevent user enumeration.', severity: 'medium' },

  // Error Handling
  { code: 'SCN-092', title: 'Improper Error Handling', category: 'Error Handling', tool: 'Fuzz + status/body diff', description: 'Test for improper error handling that leaks information.', severity: 'medium' },
  { code: 'SCN-093', title: 'Error Output Identification', category: 'Error Handling', tool: 'Fuzz + status/body diff', description: 'Identify and analyze error outputs from fuzzing.', severity: 'medium' },
  { code: 'SCN-094', title: 'Analyze Various Outputs', category: 'Error Handling', tool: 'Fuzz + status/body diff', description: 'Analyze various error outputs for information leakage.', severity: 'low' },
  { code: 'SCN-095', title: 'Information Leak in Errors', category: 'Error Handling', tool: 'Fuzz + status/body diff', description: 'Detect sensitive information leaked in error messages.', severity: 'medium' },
  { code: 'SCN-096', title: 'URL Parameter Tampering', category: 'Error Handling', tool: 'Fuzz + status/body diff', description: 'Tamper URL parameters and analyze error behavior.', severity: 'medium' },
  { code: 'SCN-097', title: 'Invalid File Upload', category: 'Error Handling', tool: 'Fuzz upload payload set', description: 'Test error handling with invalid file uploads.', severity: 'medium' },
  { code: 'SCN-098', title: 'Unknown Inputs', category: 'Error Handling', tool: 'Fuzz payload set', description: 'Test error handling with unknown/unexpected inputs.', severity: 'low' },
  { code: 'SCN-099', title: 'All Error States', category: 'Error Handling', tool: 'Fuzz payload set', description: 'Map all possible error states via comprehensive fuzzing.', severity: 'low' },

  // Business Logic
  { code: 'SCN-100', title: 'Business Logic Testing', category: 'Business Logic', tool: 'Manual — requires domain understanding', description: 'Comprehensive business logic testing. Requires understanding of gold/financial domain.', severity: 'critical' },
  { code: 'SCN-101', title: 'Map App Functionality', category: 'Business Logic', tool: 'Manual — prerequisite for logic tests', description: 'Map all application functionality as prerequisite for business logic testing.', severity: 'info' },
];

const REMEDIATION: Record<string, string> = {
  'Input Handling': 'Sanitize and validate all user input server-side. Use parameterized queries, output encoding, and allowlists. Never trust client-side validation alone.',
  Configuration: 'Disable directory listing, remove backup/sensitive files from web roots, and enforce least-privilege file permissions.',
  'Server Security': 'Set security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options), update all JS libraries, and remove version banners.',
  Infrastructure: 'Restrict origin server access, configure WAF/CDN properly, and avoid exposing internal infrastructure details.',
  'Automated Scanning': 'Address all findings from automated scanners. Patch vulnerable services and close unnecessary ports.',
  OTP: 'Enforce OTP length >= 6, expiration <= 2-5 minutes, single-use policy, and rate limiting on OTP endpoints.',
  'OTP & Password': 'Implement rate limiting, account lockout, and CAPTCHA on authentication endpoints.',
  'Forget Password': 'Use secure, random, single-use reset tokens with expiration. Do not leak account existence in reset responses.',
  'Sign-In / Sign-Up': 'Use parameterized queries on all auth endpoints. Implement input validation and rate limiting.',
  'Userprofile / Details / IDOR': 'Use indirect object references or server-side authorization checks on every object access.',
  Session: 'Use cryptographically random session tokens, enforce expiry, and rotate tokens after privilege changes.',
  'JWT Attacks': 'Use strong signing keys, reject alg:none, validate KID/JKU headers, and never trust client-provided JWKs.',
  'Service Request': 'Validate and sanitize all service request parameters server-side. Use parameterized queries.',
  'Cryptography / Secret Key': 'Use TLS 1.2+, disable weak ciphers, and never embed secrets in client-side code.',
  'Financial Logic': 'Implement server-side transaction validation, atomic operations, and reconciliation checks. Use database locks for concurrent financial operations.',
  'Admin Panel': 'Restrict admin panel access by IP allowlist and strong authentication. Disable public registration.',
  'Application Logic': 'Enforce server-side authorization and validation on all business logic flows.',
  'Client-Side': 'Set Cache-Control: no-store on sensitive pages. Avoid storing sensitive data in localStorage/sessionStorage.',
  'Compliance (FATA)': 'Ensure compliance with FATA and central bank requirements: unique profiles, IP logging, 6-month log retention, and geo-restricted API access.',
  'Rate Limiting': 'Implement robust rate limiting that accounts for case, trailing slashes, header manipulation, and concurrent requests.',
  Critical: 'Enforce strict server-side authorization for all admin-level operations. Never trust client-side role checks.',
  'Information Gathering': 'Minimize technology fingerprinting by removing version headers and using WAF protections.',
  'Identity Management': 'Return uniform error messages for all authentication failures to prevent user enumeration.',
  'Error Handling': 'Implement generic error pages. Log detailed errors server-side only. Never expose stack traces to users.',
  'Business Logic': 'Conduct thorough manual business logic review with domain experts. Implement server-side invariant checks for all financial flows.',
};

// Specific advice for scenarios the scanner reports itself; others use their category's.
const REMEDIATION_BY_CODE: Record<string, string> = {
  'SCN-002': 'Turn off automatic directory listings in the web server and remove files that should not be public.',
  'SCN-003': 'Remove the file from the web root and block access to dotfiles, backups and dumps. Treat any credentials it contained as compromised and rotate them.',
  'SCN-004': 'Set Secure, HttpOnly and SameSite=Lax (or Strict) on session cookies. Leave HttpOnly off only for cookies that scripts must read.',
  'SCN-005': 'Send the missing header on every response, from the web server or a shared middleware. Introduce a Content-Security-Policy in report-only mode first.',
  'SCN-006': 'Remove version numbers from the Server, X-Powered-By and similar headers, and keep the software patched.',
  'SCN-007': 'Upgrade the library to a supported release, retest the pages that use it, and track front-end dependencies for new advisories.',
  'SCN-010': 'Confirm the issue by hand. If it is real, use parameterized queries for all database access and give the database account the least privileges it needs.',
  'SCN-014': 'Do not rely on robots.txt to hide pages. Protect sensitive paths with authentication.',
  'SCN-015': 'Allow only the HTTP methods the application uses, disable TRACE, and require authorization for methods that change data.',
  'SCN-038': 'Keep sensitive data out of readable cookies. Use a random session identifier, or signed tokens whose signature and algorithm the server verifies.',
  'SCN-050': 'Serve the site over HTTPS only, redirect HTTP to HTTPS, support TLS 1.2 and 1.3 only, and renew certificates automatically.',
  'SCN-051': 'Revoke and replace the exposed credential, then move it to the server. Anything sent to a browser is public.',
  'SCN-052': 'Revoke and replace the exposed credential, and stop including it in the response.',
  'SCN-058': 'Redirect only to relative paths or to an allowlist of trusted destinations. Reject everything else.',
  'SCN-064': 'Restrict the page to trusted networks or a VPN, and require multi-factor authentication.',
  'SCN-068': 'Send Cache-Control: no-store (or private) on personalised responses and on responses that set cookies.',
  'SCN-087': 'Remove headers and markers that identify the technology where practical, and keep the listed components patched.',
  'SCN-095': 'Show a generic error page, log details on the server only, and turn off debug output in production.',
  'SCN-102': 'Allow only an explicit list of trusted origins. Never reflect the Origin header or accept "null" together with credentials.',
  'SCN-103': 'Confirm the installed version, because distributions often backport fixes without changing it. Then upgrade to a supported, patched release.',
  'SCN-104': 'Run a production build with debug mode off, and make sure debug consoles and development servers cannot be reached from outside.',
};

const BY_CODE = new Map(SCENARIOS.map((s) => [s.code, s]));

export function getScenario(code: string): Scenario | undefined {
  return BY_CODE.get(code);
}

export function remediationFor(code: string): string {
  const category = BY_CODE.get(code)?.category;
  return REMEDIATION_BY_CODE[code] ?? REMEDIATION[category ?? ''] ?? 'Review the evidence and remediate according to vendor best practices.';
}

export function severityRank(s: Severity): number {
  return SEVERITIES.length - SEVERITIES.indexOf(s);
}
