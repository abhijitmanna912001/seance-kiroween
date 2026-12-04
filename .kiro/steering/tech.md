# Tech

## Stack
- Next.js 16.4.6 (App Router, RSC), React 19.3, TypeScript 5 strict (paths alias `@/*` -> repo root)
- `next.config.ts`: `cacheComponents: true`, `partialPrefetching: true`, `output: "standalone"`. No `reactCompiler` option (see below).
- Tailwind CSS v4 (via `@tailwindcss/postcss`, no tailwind config file; styles and theme tokens in `app/globals.css`), `tw-animate-css`
- shadcn/ui, style `base-sera`, base color `mauve`, built on `@base-ui/react` (not Radix). Only `button` and `input` are installed.
- Icons: `@phosphor-icons/react`. Motion: `motion` (`motion/react`) for the planchette and board reveals.
- Variants: `class-variance-authority`. Class merging: `cn` from `@/lib/utils` (re-exports the `cn` package).
- Theme: `next-themes` via `components/theme-provider.tsx`, forced to `dark`.
- Tests: Vitest 5 (jsdom, `vitest.setup.ts`), Testing Library, fast-check 4 (`numRuns` 100 globally).
- npm (lockfile `package-lock.json`), ESM (`"type": "module"`). Node 22 in the Dockerfile.

## Important
This Next.js version has breaking changes from what you may know. Before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` and heed deprecation notices (see `AGENTS.md`). Do not remove the `nextjs-agent-rules` block in `AGENTS.md`.

## React Compiler
The compiler itself is not enabled (no `reactCompiler` in `next.config.ts`, `babel-plugin-react-compiler` not installed). The code follows its rules anyway, and `npm run lint` enforces them as errors through `eslint-plugin-react-hooks` (`refs`, `purity`, `immutability`, `set-state-in-effect`, `set-state-in-render`, `use-memo`, `preserve-manual-memoization`). Do not add `useMemo`, `useCallback` or `React.memo`. Do not read or write refs during render.

## Commands
- `npm run dev`: dev server (run it yourself in a terminal; do not start it from an agent)
- `npm run build` / `npm run start`: production build / serve
- `npm run lint`: ESLint (flat config, `eslint-config-next`)
- `npm run typecheck`: `tsc --noEmit`
- `npm test`: `vitest --run`. Single file: `npx vitest --run <path>`. Related tests: `npx vitest related --run <file>`.
- `npm run format`: Prettier on `**/*.{ts,tsx}`
- `npx shadcn@latest add <component>`: add UI components into `components/ui`
- Before reporting done: typecheck, lint, build and tests must all pass.

## Code style (Prettier)
- No semicolons, double quotes, 2-space indent, trailing commas `es5`, print width 80, LF endings
- `prettier-plugin-tailwindcss` sorts classes, including inside `cn()` and `cva()`
- Run Prettier on `.ts` and `.tsx` files only. Never run it on `app/globals.css`: the file is not Prettier-formatted and the whole file would be rewritten.
- Import with the `@/` alias, e.g. `import { Button } from "@/components/ui/button"`
- Use `cn()` for conditional class names. Use theme tokens (`text-muted-foreground`), never hard-coded colors.

## Testing
- Test files sit next to the code: `*.test.ts(x)`, and `*.property.test.ts` for fast-check properties.
- Property tests state expected values as literals, not as imported constants. A test that imports the constant it checks passes for any value of it (see `lib/atmosphere/mapping.property.test.ts`).
- Tests that guard CSS read the shipped `app/globals.css` with `lib/atmosphere/css-test-helpers.ts` instead of a copy.
- Contrast tests: `lib/contrast.test.ts` and `lib/atmosphere/contrast.test.ts` (AA, 4.5:1). Keep them passing when changing colors or overlays.
- Mutation checks are a manual practice, not a tool: after writing tests for CSS or wiring, break the source in a targeted way (remove a class, flip a value, drop a property), confirm the suite fails, restore the file and confirm with `git diff`. A mutation that survives is a test gap, or an equivalent mutant that must be explained.

## Deployment
Single Node process: `Dockerfile` (node:22-alpine, standalone build, `node server.js`, port 3000) and `fly.toml`. In-memory sessions need one long-lived instance. No environment variables are required.
