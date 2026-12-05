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
