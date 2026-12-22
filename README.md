# Low Battery

Low Battery is a fast, top-down browser game about the hidden work of social exhaustion: trying to stay present and make genuine connections in a crowded room while protecting the energy you have left. Its two handcrafted gatherings and shared daily map use only procedural Canvas art and Web Audio; no image, audio, or game-engine assets are required.

Collect genuine moments to build Joy, seek a Quiet Zone to recharge, and reach the Quiet Exit to bank your score. Small-talk vision cones drain the Social Battery quickly, but walls block them. Daily Gathering is the same IST-date-seeded, BFS-checked challenge for everyone and does not use AI adaptation. AI Host Mode (internally `overstimulated`) keeps up to ten run summaries and lets The AI Host adapt NPC routes and safe icebreaker zones; every model result is validated, and a deterministic fallback keeps the run loop usable if providers are unavailable.

## Run locally

Requirements: Node.js 24 or newer and npm.

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. Controls: WASD or arrow keys to move, E/Space to use the exit, R to restart, and M to mute. On touch devices, use the on-screen D-pad and TAP button.

Run the checks and production build with:

```powershell
npm test
npm run build
npm run preview
```

Optional server environment variables for The AI Host are `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, and `GROQ_MODEL`. The score endpoint uses `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Keep these values in Vercel's server environment settings or a local ignored `.env.local`; never use `VITE_` prefixes for secrets. The game remains playable without any of them, and scores are kept in localStorage when the score API is unavailable.

## Supabase setup

Create a Supabase project, open **SQL Editor**, and run the contents of [`supabase.sql`](./supabase.sql). The `scores` table has public read-only RLS access; score writes use the service-role key only from the serverless `/api/score` function. Do not expose or commit that key.

## Deploy to Vercel

1. Push the repository to GitHub and sign in to Vercel.
2. Select **Add New → Project**, import `lakshmiv3322/LowBattery`, and keep the detected Vite settings: install `npm install`, build `npm run build`, output directory `dist`.
3. In **Project → Settings → Environment Variables**, add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the environments where the leaderboard should operate. Add `GEMINI_API_KEY` and/or `GROQ_API_KEY` to enable hosted AI adaptation; model variables are optional and have server defaults. These are server-side variables, not `VITE_` variables. If they are absent, game play still works and the local score fallback is used.
4. Click **Deploy**. After deployment, open the Vercel URL and test both modes, a completed score submission, and the leaderboard.
5. To connect a custom domain, open **Project → Settings → Domains**, enter the apex domain and/or `www` hostname, then add the exact DNS records Vercel displays at your DNS provider. Use the dashboard's current A/ALIAS record for the apex and CNAME target for `www`; DNS targets can vary, so use the values shown for this project rather than copying stale IPs. Return to Domains and wait for verification and automatic TLS certificate provisioning. Choose a primary domain and enable the redirect Vercel offers for the alternate hostname.

## Architecture

- `src/game.ts` owns simulation state, movement, collision, exposure, scoring, and run telemetry. `src/render.ts` only renders that state to Canvas; `src/network.ts` handles score transport and local fallback.
- `src/levels/*.json` holds the shared grid schema; `src/levelSchema.ts` loads handcrafted maps and deterministically generates/winnability-checks the daily map using the `Asia/Kolkata` calendar date.
- `shared/aiHost.ts` validates telemetry and model suggestions, including protected tiles, NPC walkability, hot-tile coverage, trap limits, and BFS reachability.
- `api/host.ts` calls Gemini and then Groq with bounded timeouts, retries a rejected/malformed response once where applicable, and uses a rule-based fallback. AI Host Mode run memory is capped at ten summaries.
- `api/score.ts` validates submissions, derives the IST day server-side, and accesses Supabase using the server-only service-role key. Public clients can only read leaderboard rows under the supplied RLS policy.
