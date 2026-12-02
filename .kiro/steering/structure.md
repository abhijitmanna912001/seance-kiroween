# Structure

```
app/            Next.js App Router: layout.tsx (fonts, ThemeProvider), page.tsx, globals.css (Tailwind + theme tokens)
components/     App components
  ui/           shadcn/ui primitives (generated, e.g. button.tsx)
  theme-provider.tsx  next-themes wrapper
hooks/          Custom React hooks (currently empty)
lib/            Utilities; utils.ts re-exports `cn`
public/         Static assets (currently empty)
.kiro/steering/ Kiro steering docs
```

## Conventions
- Aliases (from `components.json`): `@/components`, `@/components/ui`, `@/lib`, `@/hooks`, `@/lib/utils`.
- Add shadcn components with the CLI rather than hand-writing them. Edit generated files in `components/ui` sparingly.
- Put app-specific components in `components/`, not `components/ui/`.
- Components are Server Components by default. Add `"use client"` only when needed (state, effects, browser APIs).
- Routes live under `app/` using file-based routing.
- Config files at root: `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `tsconfig.json`, `.prettierrc`.
- Don't edit `.next/` or `node_modules/`.
