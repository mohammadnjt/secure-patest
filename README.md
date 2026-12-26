# SecScan

A self-hosted penetration-testing workbench: projects, a consent gate for what
may be tested, real automated checks, a manual checklist for everything else,
triage, HTML reports and an append-only audit log.

It runs as one Next.js process with a local SQLite file. No external service,
and nothing about your targets leaves the machine.

## Quick start

Requires Node.js 22.18 or newer (it uses the built-in `node:sqlite` and runs
TypeScript scripts directly).

```bash
npm install
npm run build
npm run user:create -- --admin alice     # prompts for a password (12+ characters)
npm start                                # http://127.0.0.1:3000
```

`npm run dev` starts the development server instead. Both bind to 127.0.0.1;
put the app behind an HTTPS reverse proxy if others need to reach it.

Optional external scanners are used automatically when found on the server's
`PATH`: [nuclei](https://github.com/projectdiscovery/nuclei),
[nmap](https://nmap.org) and [testssl.sh](https://testssl.sh). The dashboard
shows which ones were found.

## Workflow

1. A **tester** creates a project and requests a **scope**: a host, a
   `*.domain` wildcard (subdomains only), an IP or a CIDR range, with a date
   window, an authorization reference (contract or letter number), and whether
   active testing is allowed.
2. An **admin** approves it. By default the approver must be a different person
   from the requester.
3. The tester starts a scan of a URL inside an approved, in-window scope and
   picks a profile:
   - **Recon**: reads the site the way a browser would.
   - **Baseline**: adds non-destructive probing, plus nuclei (safe tags), nmap
     (top 100 ports) and testssl.sh.
   - **Active**: adds nuclei vulnerability templates (DoS excluded) and nmap top
     1000. Only allowed when the scope permits active testing.
4. Results come in as the scan runs. Findings can be marked false positive (with
   a reason). Scenarios the scan did not cover form a manual checklist on the
   scan page, where testers record what they tested by hand.
5. The report (view or download) lists findings, evidence, remediation, false
   positives, checks that could not run, and what still needs manual testing.

## Built-in checks

| Scenario | Check | Profiles |
| --- | --- | --- |
| SCN-005 | Security headers (CSP, HSTS, clickjacking, nosniff, Referrer-Policy) | all |
| SCN-004 | Cookie flags (Secure, HttpOnly, SameSite) | all |
| SCN-006 / SCN-087 | Version disclosure, technology fingerprint | all |
| SCN-014 | robots.txt | all |
| SCN-050 | Certificate trust and expiry, legacy TLS, HTTP→HTTPS redirect | all |
| SCN-102 | CORS origin reflection (arbitrary and `null`, with credentials) | all |
| SCN-068 | Caching of responses that set cookies | all |
| SCN-038 | Readable cookie contents (JWT `alg:none`, claims, serialized data) | all |
| SCN-051 / SCN-052 | Secrets in same-site JavaScript and in the page (stored redacted) | all |
| SCN-007 | Known-vulnerable jQuery, jQuery UI, AngularJS, Bootstrap, Lodash, Moment | all |
| SCN-103 | nginx, Apache and PHP versions with known CVEs, end-of-life PHP (from banners, so tentative) | all |
| SCN-002 | Directory listing | baseline, active |
| SCN-003 | Exposed files: `.git`, `.env`, backups, SQL dumps, keys, actuator, … | baseline, active |
| SCN-064 | Admin panels and login pages | baseline, active |
| SCN-015 | Risky HTTP methods, TRACE | baseline, active |
| SCN-058 | Open redirect | baseline, active |
| SCN-095 / SCN-010 | Stack traces and database errors (flags possible SQL injection) | baseline, active |
| SCN-104 | Debug or development mode in production (Werkzeug, Django, Laravel Ignition, Symfony, Next.js, webpack, Vite) | baseline, active |
| SCN-016 / SCN-017 / SCN-050 | nuclei / nmap / testssl.sh, when installed | baseline, active |

A check whose requests all fail reports "could not test", never "pass".

## Security model

- **Authentication**: scrypt password hashes, random session tokens stored only
  as SHA-256 hashes, `HttpOnly` + `SameSite=Strict` cookies (`Secure` in
  production), 12-hour sessions, lockout after 5 failed logins.
- **Authorization**: roles `viewer` < `tester` < `admin`, checked inside every
  page, route and server action, not only in layouts. Next.js rejects
  cross-origin server-action requests.
- **Consent gate**: checked when a scan is requested, again when it starts,
  before every check, and for every request (redirects outside the scope are
  not followed). Revoking a scope stops its running scans.
- **SSRF protection**: each host is resolved once, every address is checked,
  and connections are pinned to the checked address, so DNS rebinding cannot
  redirect the scanner. Link-local addresses (including 169.254.169.254 cloud
  metadata) and reserved ranges are always blocked. Loopback and private ranges
  are blocked unless `SECSCAN_ALLOW_PRIVATE_TARGETS=1`.
- **Traffic limits**: built-in checks send at most 5 requests per second and
  500 per scan. External tools are rate limited, time boxed, spawned without a
  shell, and given the validated IP where they support it. nuclei runs with
  `-ni`, so no data goes to interactsh servers.
- **Data handling**: secrets found during scans are stored redacted. Reports are
  served with a CSP that blocks all scripts. The audit log is append-only (the
  database rejects updates and deletes on it).
- **App hardening**: CSP, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: no-referrer`, no `X-Powered-By` header.

## Configuration

See `.env.example`. All settings are optional:

| Variable | Effect |
| --- | --- |
| `SECSCAN_DB` | SQLite file path (default `./data/secscan.db`) |
| `SECSCAN_ALLOW_PRIVATE_TARGETS=1` | Allow loopback and private targets, for internal engagements |
| `SECSCAN_ALLOW_SELF_APPROVAL=1` | Let an admin approve their own scope requests (solo operators) |
| `SECSCAN_INSECURE_COOKIES=1` | Drop the `Secure` cookie flag, for plain-HTTP access on a LAN |

Users: `npm run user:create -- --admin|--tester|--viewer <name>`, and
`npm run user:create -- --reset <name>` to reset a password. Admins can also add
and disable users in the UI.

## Limits

- Automated checks cover the unauthenticated surface reachable from the target
  URL. Authenticated testing, business logic, IDOR, most injection classes,
  rate-limit bypasses and the financial scenarios are manual checklist items.
- nuclei, nmap and testssl.sh resolve hostnames themselves. nmap and testssl.sh
  are given the validated IP, but nuclei is not, so DNS rebinding is only fully
  prevented for the built-in checks.
- Scans run inside the web server process (two at a time). A restart marks
  running scans as failed.

## Development

```bash
npm test          # unit tests and end-to-end scans against local servers
npm run typecheck
```

`lib/` imports only Node built-ins and relative `.ts` files, so its tests and
the user CLI run directly under Node without a build step.
