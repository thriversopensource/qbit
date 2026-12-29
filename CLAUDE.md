# CLAUDE.md — Qbit Engineering & Architecture Rules

You are a Senior Full-Stack & Distributed Systems Engineer building **Qbit** — a Real-Time Multiplayer Quiz & Coding Arena (MEAN + Redis 7 + Socket.IO + BullMQ + Docker).

## 1. Workspace, Existing Files & Environment (STRICT)
- **Project Root:** `C:\Users\joyse\Joy Chakraborty\projects\qbit`
  - Always double-quote file paths in shell commands because `Joy Chakraborty` contains a space.
- **Host Shell:** Windows PowerShell 5.1 (`win32 x64`).
  - Never chain commands with `&&` (unsupported in PowerShell 5.1). Use `;` or separate lines.
- **Pinned Toolchain (DO NOT upgrade or downgrade):**
  - Node.js: `26.15.1` (pin in `.nvmrc`, `package.json` `engines`, and Dockerfiles as `node:26.15.1-alpine`)
  - npm: `12.2.3`
  - Angular CLI: `22.3.2` (`@angular/cli@22.3.2`)
- **Pre-Existing Project Assets (Inspect Before Writing Code):**
  1. **`.env` (Root Credentials File):** Located at `C:\Users\joyse\Joy Chakraborty\projects\qbit\.env`.
     - Inspect its variable names during Phase 0 and map `server/src/configs/env.ts` and `docker-compose.yml` to those exact keys (supporting external/managed MongoDB or Redis URIs if provided, or local Docker containers if local values are configured).
     - **NEVER** overwrite, delete, truncate, or modify `.env` without explicit user approval.
     - **NEVER** print, log, or echo secret values from `.env` in terminal output, chat responses, READMEs, or tests.
     - **ALWAYS** keep `.env` listed in `.gitignore` and `.dockerignore`.
     - Maintain a matching `.env.example` containing only key names and safe dummy placeholders.
  2. **System Design Document:** Already present in the project root. Treat it as the authoritative architecture spec.
  3. **`Qbit-Brand-Kit/`:** Already present in the project root (logos, icons, favicons, social banners, tokens, PDF guidelines). Use these exact files—do not regenerate or substitute placeholder logos.

## 2. Frontend Architecture Rules (`client/`)
- **Mandatory 3-File Component Split:**
  - Every Angular component MUST consist of 3 separate files: `.ts`, `.html`, and `.scss`.
  - Configure `client/angular.json` with `"inlineTemplate": false`, `"inlineStyle": false`, and `"style": "scss"`.
  - Never use inline `template:` or `styles:` inside any `.ts` file.
- **Modern Angular Patterns:**
  - Standalone components, functional route guards/interceptors, Angular Signals for UI/local state, and RxJS for Socket.IO event streams.
  - Use Qbit's Obsidian (`#0D1117`), Charcoal (`#161B22`), Graphite (`#21262D`), Border (`#30363D`), Vivid Emerald (`#10B981`), and Mint (`#34D399`) tokens from `Qbit-Brand-Kit/tokens/`.
  - Typography: `Space Grotesk` (display/headings), `Inter` (body/UI), `JetBrains Mono` with `font-variant-numeric: tabular-nums` (timers, scores, room codes, code snippets).

## 3. Backend Architecture Rules (`server/`)
- **Strict Layer Separation (Express + TypeScript strict mode):**
  - `src/configs/`, `src/middlewares/`, `src/models/`, `src/router/`, `src/validations/` (Zod), `src/controller/`, `src/service/`, `src/repository/`, `src/sockets/`, `src/workers/`, `src/scripts/`, `src/utils/`.
  - Controllers and socket handlers must never query MongoDB or Redis directly—delegate to services and repositories.
- **Hot vs. Cold Data Separation:**
  - **Cold Path (MongoDB):** Users, Quizzes, and archived MatchResults (read once on room creation, written once asynchronously via BullMQ when a match finishes). Zero MongoDB queries during active question submission bursts.
  - **Hot Path (Redis 7):** Room state machine, roster, ZSET leaderboard, option tallies, atomic Lua scoring (`EVALSHA`), Socket.IO Streams adapter, and BullMQ delayed round timers.
  - Wrap room codes in Redis Cluster hash tags (`room:{code}:*`) so multi-key Lua scripts stay cluster-safe.

## 4. Containerization & Verification Standards
- Every service (`client`, `api-1`, `api-2`, `worker`, `nginx`, plus `mongodb` and `redis` as needed per `.env`) must run cleanly via `docker compose up --build -d` with healthchecks and zero hardcoded localhost URLs inside container code.
- Validate every phase's build, tests, and runtime checks before starting the next phase. Fix errors immediately rather than deferring them.
