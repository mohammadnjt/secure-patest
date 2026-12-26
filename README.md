# SecScan

A self-hosted web security scanner. Give it a target you are authorized to test,
watch the checks run live, and get a report with evidence and fixes.

![A scan in progress](docs/scan.png)

- **Real checks.** 20 built-in, non-destructive checks, plus nuclei, nmap and
  testssl.sh when they are installed.
- **Authorized targets only.** Every scan needs an approved scope.
- **Honest results.** Anything not tested is listed as not tested, never as passed.
- **Private.** One Node.js process and one SQLite file. No cloud service.

> Only scan systems you own or have written permission to test.

## Quick start

You need Node.js 22.18 or newer.

```bash
npm run setup                          # packages, nmap, testssl.sh, nuclei
npm run build
npm run user:create -- --admin alice   # asks for a password (12+ characters)
npm start                              # http://127.0.0.1:3000
```

`setup` uses pacman, apt, dnf or Homebrew and may ask for your sudo password. It
puts nuclei in `.tools/` inside the project, and is safe to run again. The
scanning tools are optional: with only `npm install`, the built-in checks still run.

Working alone? Copy `.env.example` to `.env` and set
`SECSCAN_ALLOW_SELF_APPROVAL=1`, so you can approve your own scopes.

### Test accounts

To try the app with ready-made users, seed a separate demo database:

```bash
npm run seed:demo                        # prints the password
SECSCAN_DB=./data/demo.db npm start
```

This creates `admin`, `tester` and `viewer`, all with one random password. Your
real database is not touched. To start over, delete `data/demo.db*`.

## Your first scan

1. **Create a project** in *Projects & scopes*.
2. **Request a scope:** the host or IP, a date window, and an authorization
   reference such as a contract number.
3. **Approve it** as an admin. By default this must be a different person.
4. **Press Scan**, enter the address, choose the depth and press *Start*.
5. **Review the results.** Mark false positives, record manual tests, and open
   the report or download it as a PDF.

| Profile | What it does |
| --- | --- |
| Recon | Reads the site like a browser would. No probing. |
| Baseline | Adds safe probing for exposed files, admin pages, redirects and errors. |
| Active | Adds nuclei vulnerability templates and more ports. The scope must allow it. |

| Role | Can do |
| --- | --- |
| Viewer | Read everything except user management |
| Tester | Create projects, request scopes, run scans, triage results |
| Admin | Everything, including approving scopes and managing users |

## What it checks

| Area | Checks |
| --- | --- |
| Configuration | Security headers, cookie flags, TLS and HTTPS, CORS, caching |
| Software | Version disclosure, technologies, known CVEs in nginx, Apache and PHP, outdated JavaScript libraries |
| Exposed content | `.git`, `.env`, backups, keys, directory listings, admin pages, robots.txt |
| Secrets | API keys and tokens in pages and scripts, readable cookie contents |
| Behaviour | Open redirects, risky HTTP methods, error leaks, signs of SQL injection, debug mode in production |

The *Scenario catalog* page shows the full list and which items are automatic.
The rest appear as a manual checklist on every scan.

## Settings

All optional. See `.env.example`.

| Variable | Effect |
| --- | --- |
| `SECSCAN_DB` | Database file (default `./data/secscan.db`) |
| `SECSCAN_ALLOW_SELF_APPROVAL=1` | Admins may approve their own scopes |
| `SECSCAN_ALLOW_PRIVATE_TARGETS=1` | Allow localhost and private network targets |
| `SECSCAN_INSECURE_COOKIES=1` | Allow sign-in over plain HTTP on a LAN |
| `SECSCAN_TOOLS` | Folder for tools installed by `npm run setup` (default `./.tools`) |
| `SECSCAN_REPORT_COMPANY` | Your company name on the report cover |
| `SECSCAN_REPORT_LOGO` | Path to a PNG, JPEG or SVG logo for the cover (up to 1 MB) |

PDF reports need Chrome or Chromium on the server; page numbers need version 131
or newer. Without a browser, reports download as HTML.

To reset a password: `npm run user:create -- --reset <name>`

The app listens on 127.0.0.1 only. To share it, put it behind an HTTPS reverse
proxy. To back it up, stop the app and copy the `data/` folder.

## How it stays safe

- **Scope is enforced throughout:** when a scan is requested, when it starts,
  between checks and on every built-in request. Revoking a scope stops its scans.
- **No unwanted targets:** addresses are checked and pinned before connecting.
  Cloud metadata addresses are always blocked.
- **Gentle traffic:** built-in checks send at most 5 requests per second and 500
  per scan.
- **Careful storage:** passwords are hashed with scrypt, secrets found by the
  built-in checks are stored redacted, and the audit log cannot be edited or
  deleted through the database.

## Limits

- Automatic checks only see what is reachable without signing in. Business logic,
  access control and most injection testing are manual.
- CVE matches come from version banners, so confirm them before reporting.
- nuclei resolves hostnames itself, so DNS pinning does not cover it.
- Restarting the app stops running scans and marks them as failed.

## Development

```bash
npm run dev         # development server
npm test            # unit tests and scans of local test servers
npm run typecheck
```

| Path | Contents |
| --- | --- |
| `app/`, `components/` | Pages and UI |
| `lib/scanner/` | Scan engine, checks and external tools |
| `lib/scenarios.ts` | Scenario catalog |
| `lib/actions.ts` | Every change a user can make, with its permission check |
