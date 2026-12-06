---
name: tickmark
---
Tasks for tickmark. Add one with: clask add "Title"
Format: https://github.com/Thenlie/clask#format

---
id: point-openbeta-writes-at-production
title: Point OpenBeta writes at production before release
priority: 3
status: todo
tags: [openbeta, release]
created: 2026-12-04
---
Contribute writes (`gqlWrite` in `src/openbeta/client.ts`) go only to `EXPO_PUBLIC_OPENBETA_WRITE_ENDPOINT`, which `.env.local` points at a local openbeta-graphql server. There is no production fallback, so dev builds can't write to the live API. Explore reads already use https://api.openbeta.io.

Before release, set the write endpoint to https://api.openbeta.io for production builds (e.g. EAS environment variables) and remove the TODO in `client.ts`.

Note: the local write target is currently broken. Port 4000 on the dev machine is taken by the jsmud-api container, and the local openbeta-graphql server isn't running.

---
id: add-openbeta-auth-and-login-ui
title: Add OpenBeta auth and login UI
priority: 1
status: in-progress
tags: [auth, openbeta, ui]
created: 2026-12-05
effort: l
---
Every OpenBeta write (`updateClimbs`, `updateClimb`, `addArea`, media, ticks) needs an authenticated user, and `updateClimbs`/`updateClimb`/`addArea` need the Editor role (`src/auth/permissions.ts` in openbeta-graphql). Tickmark currently sends no auth header, so all submissions will be rejected with 401.

- Work out OpenBeta's auth flow (Auth0) and how a mobile client gets a token. Prefer `expo-auth-session` and store tokens in `expo-secure-store`.
- Add login/logout UI and show the signed-in user.
- Send `Authorization` from `gqlWrite` in `src/openbeta/client.ts`. Reads stay anonymous.
- Offline first: drafting and queueing must work signed out and offline. Only sending needs a token. Refresh expired tokens before sending, and keep climbs `pending` (not `failed`) when the user isn't signed in or the token has expired.
- Handle users who are signed in but lack the Editor role with a clear message.

---
id: use-bulkareas-for-area-downloads
title: Use bulkAreas for area downloads
priority: 2
status: todo
tags: [openbeta, offline, downloads]
created: 2026-12-05
effort: m
---
`src/openbeta/download-queue.ts` walks a downloaded area's tree one `area` query per node (`refreshArea`, 3 at a time). The `bulkAreas(ancestors, limit, offset)` query returns a whole subtree in pages, which should cut a big download from hundreds of requests to a few.

- `ancestors` must have at least 2 elements, so shallow roots (countries, top-level regions) still need the per-node walk or a fallback.
- Keep downloads resumable and safe to re-run: store progress per page in the database the way the walk does now.
- Check which fields `bulkAreas` returns (climbs, pitches, media) so the climb detail screen still works offline.
- Keep `MAX_DOWNLOAD_CLIMBS` and the free-space check.

---
id: edit-existing-climbs-with-updateclimb
title: Edit existing climbs with updateClimb
priority: 3
status: todo
tags: [openbeta, ui, explore]
created: 2026-12-05
effort: l
blocked_by: [add-openbeta-auth-and-login-ui]
---
Let users fix an existing OpenBeta climb from its explore page (`src/app/(tabs)/explore/climb/[id].tsx`) using `updateClimb(input: SingleClimbInput!)`, which updates one climb by ID without needing the parent area. Requires the Editor role.

- Add an edit action and form on the climb page (name, grade, disciplines, description, location, protection, FA, length, bolts, pitches). Reuse the contribute form components where possible.
- Offline first: save edits locally as they're typed, queue them like new climbs, and show sync status (draft, pending, submitted, failed).
- Send only changed fields, and make retries safe so a lost response can't apply an edit twice.
- Update the cached climb after a successful send.

---
id: create-new-areas-with-addarea
title: Create new areas with addArea
priority: 4
status: todo
tags: [openbeta, ui, contribute]
created: 2026-12-05
effort: m
blocked_by: [add-openbeta-auth-and-login-ui]
---
Let users create a new crag or sub-area when the one they need doesn't exist, using `addArea(input: AreaInput)` (name, parentUuid, isLeaf, isBoulder, isDestination). Requires the Editor role.

- Add a create-area flow, reachable from contribute when picking an area and from explore area pages.
- Offline first: users will create areas at the crag. Store new areas locally with a temporary id so climbs can be drafted under them, and queue the area for sending.
- Send the area before any climbs queued under it, then move those climbs to the real uuid OpenBeta returns.
- `addArea` has no client-supplied id, so a retry after a lost response could create a duplicate. Find a way to detect that before resending (e.g. look up by name under the parent).

---
id: log-ticks
title: Log ticks
priority: 5
status: todo
tags: [openbeta, ui, ticks]
created: 2026-12-05
effort: l
blocked_by: [add-openbeta-auth-and-login-ui]
---
Let users log ascents (ticks) of climbs with `addTick`, `editTick` and `deleteTick`, and show their ticks with `userTicks` / `userTicksByClimbId`.

- Tick input: name, climbId, userId, dateClimbed, style, attemptType, grade, notes, source (`OB`).
- Add a tick action on climb pages and a list of the user's ticks.
- Offline first: ticks will often be logged at the crag. Save locally, queue, and show sync status.
- `addTick` has no client-supplied id, so make retries safe against duplicates.
- Upstream: the tick mutations have no rule in `permissions.ts` and the resolvers don't appear to check the user. Confirm how auth works for ticks before building on them, and consider reporting it to OpenBeta.

---
id: request-openbeta-auth0-client
title: Request OpenBeta Auth0 client
priority: 1
status: in-progress
tags: [auth, openbeta]
created: 2026-12-06
effort: s
links:
  - https://github.com/OpenBeta/open-tacos/tree/develop/AuthProvider/postLoginAction
---
Sign-in needs a Native Auth0 application for Tickmark in OpenBeta's tenant. The API checks tokens against OpenBeta's signing keys, so a tenant of our own won't work, and their Auth0 config lives in the dashboard (not in code), so a maintainer has to create it.

- Ask on the OpenBeta Discord for a Native app: no client secret, Authorization Code + PKCE, refresh tokens with rotation, callback `tickmark://callback`, ideally flagged third-party. Dev tenant (`dev-fmjy7n5n.us.auth0.com`) first, prod before release.
- Confirm the post-login Actions run for every client, so tokens carry the `roles`/`uuid` claims.
- Put the domain and client ID in `.env.local` (`EXPO_PUBLIC_AUTH0_DOMAIN`, `EXPO_PUBLIC_AUTH0_CLIENT_ID`) and in EAS environment variables for builds.
- Then test sign-in end to end against a local openbeta-graphql started with `yarn serve` (real auth, not `serve-dev`).
