# Aura OS architecture

Aura OS is a local-first React and TypeScript application. The delivered build is a browser-only static site. The root route starts in Household; the dashboard remains available at `/dashboard`. Health, breathing, finance, goals, shopping, household, analytics, settings and supported voice commands run on the user's device.

Vite builds the app into `dist/`. The client handles `/`, `/dashboard`, `/health`, `/finance`, `/analytics`, `/voice-assistant`, `/shopping`, `/goals`, `/settings`, `/day-center` and `/household`. Static hosting must serve `index.html` as the fallback for these client routes. `public/manus-routes.json` lists direct-entry routes for the managed preview.

Dexie stores user records in browser IndexedDB, including household tasks in their own table. The database migrates older profiles forward without clearing existing data. Household records are included in version 3 backups; version 1 and 2 backups remain importable. Zustand holds transient UI state. The PWA service worker caches the client shell and static assets for use after the first successful load. User records stay in the current browser profile. Browser speech recognition is optional; typing remains available when unsupported. Unrecognized input shows local command examples.

The Obsidian Gold design remains intact: near-black surfaces, gold accents, cyan light for the Aura sphere, responsive panels, and reduced-motion support. Health → Breathing includes Relaxation `4–4–6–2`, Concentration `4–4–4–4`, and Quick Sleep `4–7–8–0`, with editable phases, presets, countdown, pause, reset, and the animated blue sphere inside a gold ring.

The project uses the committed npm lockfile, pinned npm version, and Vite build output in `dist/`. The export contains only the browser application, local assets, and build instructions. It requires no user credentials or paid provider account.
