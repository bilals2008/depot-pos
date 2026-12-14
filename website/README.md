# Orion Orbit — website

Marketing and download page for the Orion Orbit desktop POS.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/
```

## Deploying to Vercel

1. Import `bilals2008/depot-pos` in Vercel.
2. Set **Root Directory** to `website`.
3. Framework preset: Vite. Build: `npm run build`. Output: `dist`.

`vercel.json` already carries the preset and output directory.

## Where things live

| Path | Purpose |
| --- | --- |
| `src/components/sections/` | One file per page section |
| `src/components/layout/` | Header, footer, section shell |
| `src/components/ui/` | Button, icons, logo, theme toggle |
| `src/components/motion/` | Hero SVG orbit |
| `src/data/` | Screens, features, changelog copy |
| `src/lib/` | Site config, release fetch, theme |
| `public/screenshots/` | App screenshots (AVIF, 1280×935) |

The download button resolves the versioned installer from the latest GitHub
release, with the releases page as a fallback.
