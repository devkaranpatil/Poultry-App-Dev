# Deploying for free

The whole app on free tiers, for a first launch: the frontend on Cloudflare Pages, the API and the AI on an Oracle
Cloud Always Free ARM server in Mumbai, the database and login on Supabase (already in use), and the API's
address from DuckDNS with HTTPS by Caddy. Chosen on 2026-11-08; prices and limits were checked that day.

| Part | Where | Cost |
|---|---|---|
| Frontend (`npm run build`, static) | Cloudflare Pages, `<project>.pages.dev` | free, commercial use allowed, no bandwidth cap |
| API and AI (`backend/`) | Oracle Cloud Always Free, Ampere A1: 2 OCPU, 12 GB, Ubuntu 24.04, Mumbai | free |
| Address and HTTPS for the API | DuckDNS subdomain, Caddy certificate | free |
| Database and login | Supabase free project (the existing one) | free |

## What the free setup costs in other ways

- **AI answers are slow:** two ARM cores take minutes per answer (a laptop's 15 W CPU takes 40-90 s). Every other
  feature is unaffected. The search falls back to keywords when it runs past its time limits, which are raised below.
- **Oracle:** Always Free resources exist only in the home region chosen at sign-up (this project's account is in Mumbai, which often has
  no free ARM capacity). Sign-up asks for a card to verify identity. Oracle's policy allows it to reclaim Always Free
  instances that stay idle; check the current terms when you sign up.
- **Supabase free:** a project pauses after a week without activity, and its built-in email sender has a very low
  hourly limit. Set up Resend as SMTP (free tier, needs a domain of your own) before inviting many users.
- **Addresses:** `*.pages.dev` and `*.duckdns.org` until a domain is bought. A domain is the first thing worth paying
  for (it also unlocks Resend email).

## Checklist (status 2026-11-28: live at https://kukkut.pages.dev with the API at https://kukkut-api.duckdns.org)

Done already: the code, scripts and this guide are on `main`; an SSH key for the server exists on the owner's laptop
at `~/.ssh/kukkut_oracle` (public key `~/.ssh/kukkut_oracle.pub`, comment `kukkut-oracle`). Left, in order:

- [x] Oracle Cloud account, home region **India West (Mumbai)** (the owner's account, 2026-11-27) (step 1)
- [x] The server: Ubuntu 24.04, VM.Standard.A1.Flex, 2 OCPU, 12 GB, 50 GB disk; paste the contents of
      `~/.ssh/kukkut_oracle.pub` as its SSH key; note its public IP (step 2)
- [x] Ingress rules for TCP 80 and 443 in the subnet's security list (step 2)
- [x] DuckDNS subdomain pointing at the public IP, for example `kukkut-api.duckdns.org` (step 1 and 2)
- [x] Log in: `ssh -i ~/.ssh/kukkut_oracle ubuntu@<server-ip>`, then run `setup.sh` (step 3)
- [x] Copy the documents and the search cache, with `-i ~/.ssh/kukkut_oracle` on each `scp` (step 4)
- [x] `backend/.env` on the server: take `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `DATABASE_URL` from this
      laptop's `backend/.env` (never commit them), add the production values in step 4, then start the service
- [x] Cloudflare Pages project from the GitHub repo, with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from
      this laptop's `.env` and `VITE_API_BASE_URL` set to the DuckDNS address (step 5)
- [x] `CORS_ORIGINS` on the server set to the `pages.dev` address once Cloudflare gives it; restart the service
- [x] Supabase sign-in URLs for the `pages.dev` address (step 6)
- [ ] PR previews (`.github/workflows/preview-frontend.yml`): `CORS_PREVIEW_SUFFIX=kukkut.pages.dev` in the server's
      `backend/.env` and restart the service; optionally add `https://*.kukkut.pages.dev/**` to Supabase's redirect URLs
      so email-link sign-in works on previews
- [x] The launch checks (step 7; `deploy/smoke.sh` passed 7 of 7 on 2026-11-28)
- [x] `harden.sh` on the server, the deploy key and the deploy workflow's secret and variables (step 8, 2026-11-28;
      the first automatic deploy and its smoke tests passed)

The repository is private, so the server pulls over SSH with its own read-only GitHub deploy key
(`~/.ssh/github_read` on the server, "kukkut-server (read-only)" under the repo's Deploy keys; remote
`git@github.com:devkaranpatil/Poultry-App-Dev.git`). GitHub's host key on the server came from `gh api meta`.

## 1. Accounts

1. **Oracle Cloud**: sign up, home region **India West (Mumbai)**.
2. **Cloudflare**: sign up (Pages is under Workers & Pages).
3. **DuckDNS** (duckdns.org): sign in, create a subdomain, for example `poultry-planner-api`. Keep the token.

## 2. The Oracle server

1. Compute > Instances > Create instance.
   - Image: **Canonical Ubuntu 24.04** (aarch64).
   - Shape: **VM.Standard.A1.Flex**, 2 OCPU, 12 GB memory (the whole [Always Free allowance](https://docs.oracle.com/iaas/Content/FreeTier/resourceref.htm); the server had 4 OCPU, 24 GB until 2026-12-27) ("Always Free-eligible").
   - Networking: create a VCN with a public subnet, assign a public IPv4 address.
   - Add your SSH public key. Boot volume: 50 GB (Always Free covers up to 200 GB in total).
2. If it says "out of host capacity" (common in Mumbai, which has one availability domain), run `python deploy/oracle/claim_instance.py --ssh-key ~/.ssh/kukkut_oracle.pub`. It needs `pip install oci` and an API key in `~/.oci/config` (Profile > Tokens and keys > Add API key). It creates the network with ports 22, 80 and 443 open, then asks for the server every 60 s until Oracle has room, and prints the public IP. It refuses sizes above the Always Free allowance.
3. Networking > the VCN > the subnet's security list > add ingress rules for TCP **80** and **443** from `0.0.0.0/0`.
4. In DuckDNS, set your subdomain's IP to the instance's public IP.

## 3. Set up the server

```sh
ssh ubuntu@<server-ip>
git clone https://github.com/devkaranpatil/Poultry-App-Dev.git /tmp/poultry
DOMAIN=poultry-planner-api.duckdns.org bash /tmp/poultry/deploy/oracle/setup.sh
```

`setup.sh` installs Node.js 20, git and Caddy, opens ports 80 and 443 in the server's own firewall, clones the app to
`/opt/poultry`, installs the backend, downloads the AI models (about 3.2 GB) and installs the `poultry-api` service.

## 4. Documents, search cache and settings

The official documents are not in git (some are copyrighted), and indexing them on two cores is slow. Copy both from
the laptop that already has them, from the project folder:

```sh
scp -r datasets/knowledge/text ubuntu@<server-ip>:/opt/poultry/datasets/knowledge/
scp backend/.data/rag-embeddings.json ubuntu@<server-ip>:/opt/poultry/backend/.data/
```

Then on the server, `nano /opt/poultry/backend/.env` and set:

```sh
NODE_ENV=production
PORT=5000
CORS_ORIGINS=https://<project>.pages.dev
# Supabase > Project Settings > Database > Connection string > Session pooler
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable key>
# Two cores: use both, and give the document search longer before it falls back to keywords.
LLM_THREADS=2
RAG_EMBED_TIMEOUT_MS=60000
RAG_RERANK_TIMEOUT_MS=180000
```

Optionally `DATABASE_SSL_CA` (see `backend/.env.example`). For faster but weaker answers, `LLM_MODEL_URI` can point to
Qwen3-1.7B (also in `.env.example`); the evaluation score of 78/85 was measured with the default Qwen3-4B.

Start it and check:

```sh
sudo systemctl start poultry-api
journalctl -u poultry-api -f           # watch it load the models; Ctrl+C to stop watching
curl https://poultry-planner-api.duckdns.org/api/health
```

## 5. Cloudflare Pages (frontend)

Workers & Pages > Create > Pages > Connect to Git > `devkaranpatil/Poultry-App-Dev`, branch `main`.

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variables | `NODE_VERSION=20`, `VITE_API_BASE_URL=https://poultry-planner-api.duckdns.org`, `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`, `VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>` |

`public/_redirects` sends every path to `index.html`, so links such as `/estimate` and `/visualizer?step=cost` open
directly. Each push to `main` redeploys the frontend once the project is connected to Git.

That fallback must not reach `/assets/*`: a missing build file would come back as `index.html` with the year-long
immutable header, and the browser and service worker would keep that HTML as the script or stylesheet. The Pages
Function `functions/assets/[[path]].js` returns a `404` (`no-store`) for those instead; it runs only on `/assets/*`, so
pages and images stay free static requests. `wrangler pages deploy` uploads the `functions/` folder from the repo root.

The `kukkut` project was created on 2026-11-28 by direct upload (`npx wrangler pages deploy dist --project-name=kukkut --branch=main`,
built with `VITE_API_BASE_URL=https://kukkut-api.duckdns.org`). Cloudflare cannot switch a direct-upload project to
its own Git builds, so `.github/workflows/deploy-frontend.yml` builds and uploads it on every push to `main` that
touches the frontend. It reads the repository variables `CLOUDFLARE_ACCOUNT_ID`, `VITE_API_BASE_URL`,
`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and the secret `CLOUDFLARE_API_TOKEN` (a token named
`github-actions-kukkut-pages`, Cloudflare Pages: Edit on the one account only).

## 6. Supabase

Authentication > URL Configuration: Site URL `https://<project>.pages.dev`; Redirect URLs
`https://<project>.pages.dev/oauth/google/callback` and `https://<project>.pages.dev/reset-password`. Google sign-in and
SMTP as in `backend/.env.example`.

### As set up on 2026-11-28

- Google Cloud project `kukkut`: an External consent screen named Kukkut, published to production (only the email
  and profile scopes, so no Google review), with home, privacy (`/privacy`) and terms (`/terms`) links and the
  authorized domain `kukkut.pages.dev`. Web OAuth client "Kukkut Supabase sign-in": JavaScript origins
  `https://kukkut.pages.dev` and `http://localhost:8080`, redirect URI
  `https://pfsdufwnnabuivhdzhmp.supabase.co/auth/v1/callback`. Its ID and secret are in Supabase > Providers > Google.
- Supabase redirect URLs: `/oauth/google/callback`, `/reset-password` and `/login` on kukkut.pages.dev, plus
  `http://localhost:8080/**`.
- Auth emails: Supabase's built-in mailer delivers only to the project's team members, so new users never got their
  confirmation link. Custom SMTP uses Gmail (`smtp.gmail.com`, port 465, the owner's Gmail with an app password from
  myaccount.google.com/apppasswords, about 500 messages a day). Move to Resend once the app has its own domain.

- Sign-up and password emails must hold a code (`{{ .Token }}`) for the popups in the app. Paste
  `supabase/templates/confirmation.html`, `recovery.html` and `magic_link.html` into Authentication > Emails ("Confirm
  sign up", "Reset password" and "Magic link"). Without the code, only the link in the email works.

### Facebook

Its button is hidden until Meta approves the app for the public; add `facebook` to `SHOWN` in
`src/components/auth/SocialButtons.tsx` to show it. Until the provider is switched on in Supabase > Authentication > Providers, pressing it
says it isn't ready yet. It uses the same callback as Google, `https://pfsdufwnnabuivhdzhmp.supabase.co/auth/v1/callback`, and returns to `/oauth/google/callback`
in the app, so the redirect URLs above need no change.

- Facebook: an app on developers.facebook.com with Facebook Login, the callback under Valid OAuth Redirect URIs, the
  `email` permission next to `public_profile`, and the `/privacy` link. Its App ID and secret go in Supabase.

## 7. Check the launch

- `https://<project>.pages.dev` loads; `/estimate` gives a result without an account.
- Sign up, design the recommended shed, open Cost: the figures and "Up to date" appear.
- Ask the advisor a question on Cost and wait for the answer (minutes on this server).
- Reset a password: the email arrives (watch the Supabase email limit).

Automated version: `bash deploy/smoke.sh` checks the API health and database, the assistant, a farm calculation,
CORS for the frontend's origin, the home page and `/estimate`, and (with `SUPABASE_URL` and
`SUPABASE_PUBLISHABLE_KEY` set) that Google sign-in is enabled.

## 8. Hardening, timers and the deploy key

Once, on the server, after `setup.sh`:

```sh
DEPLOY_PUBKEY="$(cat github-actions-deploy.pub)" bash /opt/poultry/deploy/oracle/harden.sh
```

It turns on automatic security upgrades, makes SSH keys-only with no root login, installs the PostgreSQL 17 client and
three daily timers (UTC): `poultry-backup` 21:00 (`deploy/oracle/backup.sh`), `poultry-prewarm` 21:30
(`npm run cache:prewarm`) and `poultry-keepalive` 06:00 (`npm run db:keepalive`, so the free Supabase project never
pauses). With `DEPLOY_PUBKEY` it also adds GitHub Actions' deploy key, which may run only
`deploy/oracle/ssh-deploy.sh` (`deploy <sha>` or `rollback`).

Backups: `~/backups/kukkut-<UTC time>.sql.gz`, the newest 7 kept, the `public` schema only (the sign-in accounts are in
Supabase's `auth` schema, which Supabase manages). Set `BACKUP_UPLOAD_URL` in `backend/.env` to an Object Storage
pre-authenticated request URL (ending in `/o/`) to copy each one off the server too. `BACKUP_DATABASE_URL` overrides
the connection; otherwise a transaction-pooler `DATABASE_URL` (port 6543) is switched to the session port 5432.
Restore into an empty database: `gunzip -c kukkut-<time>.sql.gz | psql "$DATABASE_URL"`.

Off-site backups (added 2026-12-13): `.github/workflows/db-backup.yml` dumps the `public` **and** `auth` schemas every
night at 03:00 India time, encrypts the dump with a passphrase (the repository is public, so its artifacts are too) and
keeps it as a run artifact for 30 days. It needs two repository secrets (Settings > Secrets and variables > Actions):
`SUPABASE_DB_URL`, the session-pooler connection string with its password, and `BACKUP_PASSPHRASE`, a long random
passphrase also kept outside GitHub. Run it once by hand (Actions > Database backup > Run workflow) to check it.
Restore: download the artifact, `gpg --decrypt kukkut-db-<time>.dump.gpg > kukkut.dump`, then
`pg_restore --clean --if-exists --no-owner --no-privileges -d "$TARGET_DB_URL" kukkut.dump`.

Error monitoring: the frontend reports to Sentry project `kukkut-web` through the GitHub variable `VITE_SENTRY_DSN`
(set). The API reports to `kukkut-api` only when `SENTRY_DSN` is in the server's `backend/.env` (copy it from Sentry >
kukkut-api > Settings > Client Keys, then `sudo systemctl restart poultry-api`); as of 2026-12-13 that project has
never received an event.

## Updating

Frontend: push to `main` (`.github/workflows/deploy-frontend.yml`).

API: after CI passes on `main`, `.github/workflows/deploy-api.yml` runs `deploy <sha>` over SSH, then
`deploy/smoke.sh`, and `rollback` if a smoke test fails. `deploy/oracle/update.sh` itself rolls back when the API is
not healthy within 120 s, reinstalls packages only when `backend/package*.json` changed, and keeps the commit that ran
before in `/opt/poultry/.deploy/previous`. By hand on the server: `bash /opt/poultry/deploy/oracle/update.sh`
(latest `main`), `... update.sh <sha>` or `... update.sh --rollback`.

The speech program (TinyASR, `docs/adr/0008-server-speech.md`) is installed by `setup.sh`, and by `update.sh` when it is
missing or its pinned packages changed. A server set up before 2027-01 needs this once, after the first deploy that has
it (that deploy still runs the older `update.sh`):

```sh
sudo apt-get install -y python3-venv
cd /opt/poultry/backend && npm run speech:install && sudo systemctl restart poultry-api
curl -s https://<api>/api/voice        # "hears":true
```

To turn it off, set `SPEECH_PYTHON=off` in `backend/.env` and restart: the browsers' own speech recognition is used.

The workflow needs the secret `ORACLE_DEPLOY_SSH_KEY` (private half of the deploy key) and the variables `ORACLE_HOST`
and `ORACLE_SSH_KNOWN_HOSTS` (`ssh-keyscan -t ed25519,ecdsa <server-ip>`, checked against the server's own
`/etc/ssh/ssh_host_*_key.pub`).
