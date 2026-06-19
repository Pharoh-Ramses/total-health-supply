<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Cursor Cloud specific instructions

This is a Next.js 16 (Turbopack) e-commerce app ("Total Health Supply"): Clerk auth, Sanity CMS (`/studio`), Drizzle ORM on Neon Postgres, and a WooCommerce import script. Scripts live in `package.json`; the only check is `npm run lint` (no test framework is configured).

- `.env.local` is required for the app to boot. At minimum it needs the non-secret Sanity identifiers (`NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`) from `.env.example`; otherwise `sanity/env.ts` throws on startup. The update script does not create this file, so create it if missing.
- Clerk runs in **keyless development mode** automatically when no Clerk keys are set. The first request provisions a temporary Clerk dev instance and writes keys to the gitignored `.clerk/` dir — no secret needed for local auth. For sign-up testing, use a Clerk test email (`anything+clerk_test@example.com`) with verification code `424242`. To use a real Clerk app instead, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
- The Clerk middleware lives in `proxy.ts` (Next 16 renamed `middleware` → `proxy`), not `middleware.ts`.
- `/studio` (Sanity Studio) returns 500 under `next dev`: its page is `export const dynamic = 'force-static'`, so Clerk's `auth()` (invoked via the root-layout `ClerkProvider`) has no request/middleware context during static generation. This is independent of secrets. Home (`/`), `/sign-in`, `/sign-up`, and `/account` all work.
- `DATABASE_URL` (a Neon serverless HTTP connection string) is NOT set by default. It is only needed for DB-backed code (`lib/db`) and the `db:*` drizzle scripts (`db:migrate`, `db:push`, `db:studio`); the home/auth pages do not touch the DB. Set it as a secret to do database work — a plain local Postgres TCP URL will not work with the `@neondatabase/serverless` HTTP driver.
- `npm run woo:fetch` requires `WOO_API_KEY` and `WOO_API_SECRET` (WooCommerce REST credentials); it writes to the gitignored `data/`.
