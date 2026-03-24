# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   ├── api-server/         # Express API server
│   └── running/            # Expo React Native running tracker app
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/                # Individual .ts scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── tsconfig.json
└── package.json
```

## Artifacts

### `artifacts/running` — Running Tracker (Expo Mobile App)

A polished running tracker mobile app with:
- **Real-time GPS map** using `react-native-maps` (1.18.0, pinned for Expo Go compatibility)
- **Live polyline trace** of the running route on a dark-styled map
- **Speed in km/h** shown live during a run
- **Distance in km** computed using Haversine formula between GPS points
- **Elapsed time** counter
- **Pace (min/km)** calculation
- **Run history** with full details (distance, duration, avg/max speed, pace)
- **Run detail screen** with map overview of the route

**Key files:**
- `app/index.tsx` — Main running screen (map + stats + controls)
- `app/history.tsx` — Run history list
- `app/run-detail.tsx` — Detail view of a completed run
- `context/RunContext.tsx` — Global state for run tracking
- `components/MapViewWrapper.tsx/.native.tsx/.web.tsx` — Platform-specific map component

**Platform notes:**
- Map requires iOS/Android (Expo Go) — web shows a placeholder
- Location tracking requires foreground permission
- Data persists via AsyncStorage

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes live in `src/routes/`.

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json`. Run typecheck from root: `pnpm run typecheck`.

## Root Scripts

- `pnpm run build` — typecheck + build all packages
- `pnpm run typecheck` — full type check
