# website — Orion Orbit marketing site

Static site for the Orion Orbit desktop app. Vite + React + Tailwind v4.

## Rules

- **Semantic tokens only.** No raw hex, rgb, or arbitrary palette classes in JSX.
  Tokens live in `src/index.css` and mirror the app's blue theme (`../src/index.css`).
  Use `bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-primary-foreground`.
- **Soft warm neutrals only.** Warm paper base, graphite ink, one muted green
  success dot. No blue, purple or neon. No gradients, no background grid lines,
  no glow or colored shadows.
- **Depth is hairline and soft.** Surfaces are flat; separation comes from
  `ring-1 ring-inset ring-border` and the single `shadow-soft` / `shadow-frame`
  token. Small radii (6–12px), never pills for buttons.
- **Motion is quiet.** A 10px fade-rise on load, 150–250ms hovers, active press
  scale `0.96`. No animation library; CSS in `src/index.css` only.
  Everything stops under `prefers-reduced-motion`.
- Light is the default. Dark is toggled by adding `.dark` to `<html>`;
  `@custom-variant dark` drives any dark-only styles.
- One file per section in `src/components/sections/`. Shared chrome in
  `src/components/layout/`, primitives in `src/components/ui/`, copy and
  lists in `src/data/`, logic in `src/lib/`.
- Copy stays short and concrete. No feature adjectives, no exclamation marks.

## Download link

`src/lib/release.js` reads the latest GitHub release and points each button at
its platform asset: the Windows `.exe`, the macOS `.dmg`, the Linux `.AppImage`.
If the API is rate limited the buttons fall back to the releases page, so a link
never 404s. The release workflow builds all three on a version tag.

## Scripts

```
npm install
npm run dev
npm run build
```

## Deploy

Vercel, root directory `website/`. `vercel.json` sets the Vite preset.
