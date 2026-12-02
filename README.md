# GTA Crew Tracker

The Daisy's House crew's GTA 6 completion tracker. Log in with Discord, count what you've found across 116 GTABase categories, and see how the crew stacks up.

**Live:** https://daisy-crew-tracker.pages.dev

## How it works
- **Website:** `public/` (plain HTML/JS), hosted on Cloudflare Pages.
- **API:** `functions/api/` (Cloudflare Pages Functions).
  - `/api/login` → sends you to Discord.
  - `/api/callback` → Discord sends you back; the server swaps the code for a token using the Client Secret, checks you're in Daisy's House, and sets a signed login cookie.
  - `/api/state` → your profile + everyone's progress.
  - `/api/save` → saves *your* progress (the login cookie decides whose row).
  - `/api/logout`
- **Data:** Cloudflare D1 database `daisy-crew-tracker`, table `players` (`schema.sql`).

No secrets live in this repo. The Discord application ID and server ID are public identifiers.

## Secrets (set once, stored encrypted by Cloudflare)
```
npx wrangler pages secret put DISCORD_CLIENT_SECRET --project-name daisy-crew-tracker
npx wrangler pages secret put SESSION_SECRET --project-name daisy-crew-tracker
```

## Discord setup
Developer Portal → Daisy Bot → OAuth2 → Redirects → `https://daisy-crew-tracker.pages.dev/api/callback`

## Deploy
```
npx wrangler pages deploy --project-name daisy-crew-tracker --branch main
```

## Look at the data
```
npx wrangler d1 execute daisy-crew-tracker --remote --command "SELECT name, total, datetime(updated_at/1000,'unixepoch') AS updated FROM players ORDER BY total DESC"
```

Category totals come from the [GTABase GTA 6 interactive map](https://www.gtabase.com/gta-6/map/).
