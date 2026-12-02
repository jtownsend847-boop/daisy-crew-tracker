# GTA Crew Tracker

The Daisy's House crew's GTA 6 completion tracker. Log in with Discord, count what you've found across 116 GTABase categories, and see how the crew stacks up.

- **Website:** plain HTML/JS hosted on GitHub Pages (`index.html`, `app.js`, `config.js`).
- **Login:** Discord OAuth2 (the Daisy Bot application). Only members of Daisy's House can use it.
- **Storage:** a Google Sheet, through the Apps Script in `apps-script/Code.gs`. The script checks every request with Discord, so people can only change their own progress.

No secrets live in this repo. The Discord application ID and server ID are public identifiers.

## Setup

1. **Google Sheet + script**
   - Create a Google Sheet (any name).
   - Extensions → Apps Script. Replace the editor contents with `apps-script/Code.gs`. Save.
   - Deploy → New deployment → type **Web app** → Execute as **Me** → Who has access **Anyone** → Deploy → authorize.
   - Copy the Web app URL (ends in `/exec`) into `API_URL` in `config.js`.
2. **Discord**
   - Developer Portal → your app → OAuth2 → Redirects → add the site URL exactly, e.g. `https://<user>.github.io/daisy-crew-tracker/`.

## Updating the script
After editing `Code.gs`, use Deploy → Manage deployments → edit (pencil) → Version: **New version** → Deploy, so the same `/exec` URL keeps working.

## Data
- `Progress` sheet: one row per player (Discord id, name, avatar, last update, total, counts as JSON). Written by the script.
- `Summary` sheet: a readable grid of categories × players, rebuilt on every save.

Category totals come from the [GTABase GTA 6 interactive map](https://www.gtabase.com/gta-6/map/).
