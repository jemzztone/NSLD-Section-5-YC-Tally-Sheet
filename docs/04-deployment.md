# 04 – Deployment & CI/CD Guide

## Architecture (Free Tier)

- **Frontend + API**: **Vercel** serves `client/dist` as static assets and routes `/api/*` to the Express serverless function at `api/index.js` (configured in `vercel.json`). Both share one HTTPS origin so session cookies remain first-party (`HttpOnly`, `SameSite=Lax`, `Secure`).
- **Database**: **Neon** free-tier PostgreSQL (TLS enabled).
- **CI**: **GitHub Actions** (`.github/workflows/ci.yml`) runs on every push and pull request to `main`:
  1. `npm ci`
  2. `npm run lint`
  3. `npm run migrate` against a fresh PostgreSQL 17 service container
  4. `npm test -w shared`, `npm test -w server`, `npm test -w client`
  5. `npm run build` (production Vite + PWA service worker build)

## First-Time Production Setup

1. **Create a Neon PostgreSQL database** (free tier) and copy its pooled connection string (`DATABASE_URL`).
2. **Import the GitHub repository in Vercel**:
   - Repository: `jemzztone/NSLD-Section-5-YC-Tally-Sheet`
   - Framework Preset: `Other` (handled by `vercel.json`)
   - Add **Environment Variables** in Vercel Project Settings:
     - `DATABASE_URL` = your Neon connection string
     - `SESSION_SECRET` = a random string of at least 32 characters (e.g. `openssl rand -hex 32`)
     - `ADMIN_USERNAME` = initial admin username (used once on first migration)
     - `ADMIN_PASSWORD` = initial admin password (at least 10 characters; remove after bootstrap)
3. **Run database migrations against Neon** (from your local machine with Neon's `DATABASE_URL`):
   ```bash
   DATABASE_URL="postgres://..." ADMIN_USERNAME="admin" ADMIN_PASSWORD="your-strong-password" npm run migrate
   ```
4. **Verify deployment health**:
   - Visit `https://<your-vercel-domain>/api/health` — expect `{"status":"ok","database":"ok",...}`.
   - Visit `https://<your-vercel-domain>/` — verify HTTPS, PWA install prompt, and Admin sign-in.
