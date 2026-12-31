# markOS

The personal site of Mark Chu, online at [markos.cat](https://markos.cat), in English and [Chinese](https://markos.cat/zh). It opens in the language that the browser prefers, until the visitor picks one.

![Five pixel cats in the light of a window, next to a cardboard box](public/share/en-orange.jpg)

## What is on it

- **The first screen**: one paragraph about Mark. Its words open the projects and a student card, jump to the days, link to the blog, copy the email address and change the colour of the light.
- **Five cats** under it, who follow the light. Drag the light, stroke a cat, pick one up, or move the box.
- **Every day of making things**: the last 365 days on GitHub, with one grain of light for each contribution.
- **Leave a colour**: each visitor can add one colour a day to a shared spectrum. No IP address is stored with it.
- **Say hello**: the links, and a head made of dots.
- **`/admin`**: traffic, health and SEO, for the owner only. It is in Chinese, and changes nothing on the site.

The page is complete without JavaScript, WebGPU or motion.

## Run it

You need [Bun](https://bun.sh) and Node 24.

```sh
bun install
bun run migrate:local   # makes the local database
bun dev
```

## Change it

| To change            | Edit                                                                                                                                                                                                      | Then run                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Words                | `messages/en.json` and `messages/zh.json`                                                                                                                                                                 | `bun run font:zh`               |
| Projects             | [`src/content/projects.ts`](src/content/projects.ts), their texts in `messages/` and [`src/ui/descriptions.ts`](src/ui/descriptions.ts), and their drawings in [`src/ui/figures.tsx`](src/ui/figures.tsx) | `bun run font:zh`               |
| Links, name, address | [`src/content/site.ts`](src/content/site.ts)                                                                                                                                                              |                                 |
| How the cats look    | [`src/domain/cats.ts`](src/domain/cats.ts)                                                                                                                                                                | `bun run cats`, `bun run share` |
| How the cats behave  | [`src/domain/clowder.ts`](src/domain/clowder.ts) and [`src/domain/mood.ts`](src/domain/mood.ts)                                                                                                           | `bun run cats`, `bun run share` |
| The student card     | [`scripts/render-card.ts`](scripts/render-card.ts)                                                                                                                                                        | `bun run card`                  |
| The head             | `public/portrait.webp`                                                                                                                                                                                    |                                 |
| The API              | [`src/server/contract.ts`](src/server/contract.ts)                                                                                                                                                        | `bun run openapi`               |

- `font:zh` cuts the Chinese font down to the characters that the page uses.
- `cats` draws the icon and the still picture of the room.
- `share` makes the pictures and films for link previews. It needs ffmpeg.

## How it is built

| Part        | With                                                                   |
| ----------- | ---------------------------------------------------------------------- |
| Pages       | TanStack Start, React 19, StyleX, Motion, Paraglide                    |
| Cats        | A plain 2D canvas                                                      |
| Days        | WebGPU through [vgpu](https://github.com/vercel-labs/vgpu)             |
| API         | Effect 4, described in [`openapi.json`](openapi.json)                  |
| Admin pages | [BoardUI](https://boardui.com), Tailwind, TanStack Charts, Better Auth |
| Data        | Cloudflare D1                                                          |
| Runs on     | Cloudflare Workers                                                     |

```
src/domain/    the rules, as pure functions
src/content/   projects, links and the address of the site
src/scene/     what draws the cats and the days
src/ui/        what people see and touch, with the admin pages in ui/admin/
src/server/    the API, with the admin side in server/admin/
src/client/    the browser's side of the API
src/bits/      components from React Bits, unchanged
src/board/     components from BoardUI, unchanged except for the icons
messages/      all texts, in English and Chinese
migrations/    the database
formal/        TLA+ models and Dafny proofs
openspec/      what the site must do, and why it is built this way (in Chinese)
```

## Check it

| Command                                            | What it checks                                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `bun run check`, `types`, `knip`, `deps`, `copies` | Format and lint, types, unused code, layers, copied code                              |
| `bun run specs`                                    | Every numbered scenario in `openspec/` has a test                                     |
| `bun run test:unit`                                | Pure functions                                                                        |
| `bun run test:worker`                              | The API and the database, in the Workers runtime                                      |
| `bun run test:browser`                             | The pages on desktop and phone                                                        |
| `bun run test:graphics`                            | WebGPU, on a software renderer. Run it alone                                          |
| `bun run lighthouse`                               | 100 in every Lighthouse category                                                      |
| `bun run test:mutation`                            | The tests notice when the code is changed                                             |
| `bun run test:model`                               | The real store, with simulated overlapping requests                                   |
| `bun run formal`                                   | The TLA+ models                                                                       |
| `bun run proofs`                                   | The Dafny proofs. Run `bun run proofs install` once first; it needs .NET 8 and Python |
| `bun run test:gates`                               | Each check really fails when a fault is planted                                       |

Some of them need a build first: `bun run build`. On a pull request, `CI passed` waits for all the other jobs in CI.

## Put it online

The first time, by hand:

```sh
bunx cf auth login
bunx cf d1 create --name mysite              # note the ID that it prints
export D1_DATABASE_ID=…
bunx cf d1 migrations apply "$D1_DATABASE_ID"
bun run build && bunx cf deploy --prebuilt
```

After that GitHub can do it. A merge to `main` is tested, uploaded, checked while nobody sees it, and then given to everyone. If a check fails, everyone goes back to the old version.

Set these in the repository, under _Settings → Secrets and variables → Actions_. `CLOUDFLARE_API_TOKEN` is a secret, all others are variables.

| Name                                                  | For                                                                                                  |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`                                | A token that may edit Workers and D1                                                                 |
| `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `SITE_URL` | Where to deploy                                                                                      |
| `DEPLOY_ENABLED` = `true`                             | Deploys every merge to `main`                                                                        |
| `PREVIEWS_ENABLED` = `true`, `PREVIEW_D1_DATABASE_ID` | A site for each pull request, with a separate database                                               |
| `LIVE_HISTORY` = `true`                               | Fresh days from GitHub, see below                                                                    |
| `ADMIN_ENABLED` = `true`                              | The admin pages, see below                                                                           |
| `RELEASES_ENABLED` = `true`                           | Changelog and versions. Also allow GitHub Actions to create pull requests, under _Actions → General_ |

`LIVE_HISTORY` and `ADMIN_ENABLED` are read during the build, so export them too when you deploy by hand. Before you turn them on, give the site the secrets they need with `bunx cf workers secrets update <name>`. A deployment fails when one is missing.

### Fresh days: `LIVE_HISTORY`

Needs `GITHUB_TOKEN`, a [fine-grained token](https://github.com/settings/personal-access-tokens/new) without any permissions. The site then asks GitHub every ten minutes. Without it, the page shows the copy in `data/contributions.json`.

### Admin pages: `ADMIN_ENABLED`

| Secret                                     | What it is                                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | From a [GitHub OAuth app](https://github.com/settings/applications/new) with the callback `https://markos.cat/api/auth/callback/github` |
| `BETTER_AUTH_SECRET`                       | A long random text, such as from `openssl rand -base64 32`                                                                              |
| `ANALYTICS_TOKEN`                          | A Cloudflare token that may only read the analytics of the account and the zone                                                         |
| `GOOGLE_SERVICE_ACCOUNT` (optional)        | The JSON key of a Google service account that may read Search Console. The SEO page says how to get it                                  |

Only the GitHub account whose number is in [`src/domain/gate.ts`](src/domain/gate.ts) can sign in. After that it can add passkeys.

To run the site somewhere else, also change that number, the Cloudflare IDs in [`src/server/admin/cloudflare.ts`](src/server/admin/cloudflare.ts) and the domain in [`src/server/admin/google.ts`](src/server/admin/google.ts).

## Thanks

- The glow of the days is from vgpu's `glass-sculpture` example ([MIT](src/scene/LICENSE-vgpu-examples)).
- `DitherVeil`, `SpotlightCard`, `WakeSlider` and `Lanyard` are from [React Bits](https://reactbits.dev), under [their own licence](src/bits/README.md).
- The admin pages use the free components of [BoardUI](https://boardui.com) ([MIT](src/board/README.md)).
- The head is a picture from [Unsplash](https://unsplash.com). The crest belongs to Monash University.
- The fonts are Geist and Source Han Sans (OFL).
