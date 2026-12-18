# Aura OS static requirements

## Product and routes

Deliver the existing Aura OS as a browser-only static application with all existing screens. The root route prioritizes the functional Household checklist; `/dashboard` opens the main dashboard. Household tasks persist in their own IndexedDB table and are included in backup/restore. Keep the interactive breathing block in Health → Breathing and support direct entry at `/health?breathing=1`. Client routes include `/`, `/dashboard`, `/health`, `/finance`, `/analytics`, `/voice-assistant`, `/shopping`, `/goals`, `/settings`, `/day-center`, and `/household`.

## Browser-only behavior

All application interactions run in the browser. Unrecognized voice or text input shows local command examples. Recognized commands and application data operations run on the user's device.

Persist user records in browser IndexedDB. Keep health, finance, goals, shopping, household, day-center and profile data local to each browser. Browser speech recognition is optional; text input remains available.

## Breathing block

Include Relaxation `4–4–6–2`, Concentration `4–4–4–4`, and Quick Sleep `4–7–8–0`. Selecting a mode highlights it, applies its timings and starts the cycle. Animate the gold ring and blue sphere with `requestAnimationFrame` and sinusoidal interpolation. Include phase/countdown display, pause/resume, reset, editable durations, presets `4–4–4–4`, `4–7–8`, and `5–5`, keyboard accessibility, reduced-motion support and a comfort note.

## Static delivery

Build with the committed npm lockfile into `dist/`. Include SPA fallback for client routes and local assets. Export a source package and built site suitable for static use, with no user credentials or paid provider dependency.
