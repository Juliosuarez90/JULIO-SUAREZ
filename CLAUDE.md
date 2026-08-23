@AGENTS.md

## Timezone

This app is single-location, Venezuela-only (Caracas, a fixed UTC-4 offset,
no DST since 2016). Any Server Component or domain function that computes
calendar boundaries (start of day/week/month/year) or formats a display
timestamp MUST pin `America/Caracas` explicitly — never rely on the
server's ambient local timezone. A deployed host (e.g. Vercel) defaults to
UTC, and the resulting bug is silent (wrong day/week grouping, not a
crash). This has already been found and fixed twice — commit `b036c8c`
(`app/productos/registrar/page.tsx`) and the final-review fix wave
(`lib/domain/periodo.ts`'s `calcularRangoPeriodo`, and the "Historial de
vehículos" date cell in `app/reportes/page.tsx`) — a third recurrence
shouldn't need re-discovering this rule from scratch.
