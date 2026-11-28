# 0005: Host for free: Cloudflare Pages, an Oracle Always Free server, Supabase

Status: accepted (2026-11)

## Context

Kukkut is a side project with no budget. It still needs HTTPS, a server big enough for the AI models (about 3 GB of
RAM), sign-in with email and Google, backups and monitoring.

## Decision

- **Frontend:** Cloudflare Pages (`kukkut.pages.dev`), deployed by GitHub Actions on every push to `main`, with
  Cloudflare Web Analytics (no cookies).
- **API and AI:** an Oracle Cloud Always Free Ampere A1 server behind Caddy, with HTTPS on a DuckDNS name
  (`kukkut-api.duckdns.org`). GitHub Actions deploys a commit over SSH and runs smoke tests (including one real
  advisor question). The server rolls back by itself if the API is not healthy within 120 s.
- **Database and sign-in:** Supabase (Postgres and Auth); email through Gmail SMTP.
- **Monitoring:** Sentry (browser and API), UptimeRobot, nightly database backups, and a hardened server (firewall,
  fail2ban, unattended upgrades).

## Consequences

- No running cost. The limits are free-tier quotas, which the AI chain and the answer cache are designed around.
- One server: a hardware fault means downtime until it is rebuilt from `deploy/oracle` and the backups.
- A deploy is refused when a migration in `supabase/migrations` is missing from production (the AI tables once went
  missing this way).
