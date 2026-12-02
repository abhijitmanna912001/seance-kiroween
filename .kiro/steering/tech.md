# Tech

## Stack
- Next.js 16.4.6 (App Router, RSC enabled), React 19, TypeScript 5 (strict paths alias `@/*` -> repo root)
- Tailwind CSS v4 (via `@tailwindcss/postcss`, no tailwind config file; styles in `app/globals.css`), `tw-animate-css`
- shadcn/ui, style `base-sera`, base color `mauve`, built on `@base-ui/react` (not Radix)
- Icons: `@phosphor-icons/react`
- Variants: `class-variance-authority`; class merging: `cn` from `@/lib/utils`
- Theme: `next-themes` via `components/theme-provider.tsx`
- npm (lockfile: `package-lock.json`), ESM (`"type": "module"`)

## Important
This Next.js version has breaking changes from what you may know. Before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` and heed deprecation notices (see `AGENTS.md`). Do not remove the `nextjs-agent-rules` block in `AGENTS.md`.

## Commands
- `npm run dev`: dev server
- `npm run build` / `npm run start`: production build / serve
- `npm run lint`: ESLint (flat config, `eslint-config-next`)
- `npm run typecheck`: `tsc --noEmit`
- `npm run format`: Prettier on `**/*.{ts,tsx}`
- `npx shadcn@latest add <component>`: add UI components into `components/ui`
- No test runner is configured.

## Code style (Prettier)
- No semicolons, double quotes, 2-space indent, trailing commas `es5`, print width 80, LF endings
- `prettier-plugin-tailwindcss` sorts classes, including inside `cn()` and `cva()`
- Import with the `@/` alias, e.g. `import { Button } from "@/components/ui/button"`
- Use `cn()` for conditional class names. Prefer theme tokens (`text-muted-foreground`) over hard-coded colors.
- Run `npm run typecheck` and `npm run lint` after changes.
