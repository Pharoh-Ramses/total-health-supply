<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

This repo is a Turborepo. Apps live in `apps/web` (THS storefront + merchandising) and `apps/wms` (warehouse). Shared Convex backend is `packages/backend`.

## Cloud Agent

Use Bun `1.3.14` (`packageManager` in the root `package.json`) and `bun install --frozen-lockfile`. Do not set `CONVEX_DEPLOY_KEY`. Cloud agents use an anonymous local Convex deployment on `http://127.0.0.1:3210`.

`.cursor/cloud-agent-install.sh` installs dependencies, pushes Convex once, and writes gitignored env files for `packages/backend`, `apps/web`, and `apps/wms` from the process environment (Clerk, Square, SendGrid). `.cursor/cloud-agent-start.sh` starts Convex, the storefront on port 3000, and the WMS on port 3001 when they are not already listening.

On a booted Cloud Agent those processes are already running. Merchandising is `http://localhost:3000/manage` (Load demo catalog). The WMS requires a signed-in member of the `admin` Clerk organization. If a branch changes dependencies, run `bun install` again.
