# Mark Chu's homepage

A name made of light, and three pieces of glass in front of it. Each glass is a command: `grep`, `sort`, `head`. Drag one past another and the list of projects changes, because the order of a pipeline decides its result.

![The first screen](public/share.jpg)

Below that: a year of contributions, one grain of light each. The latest posts from the blog. A spectrum to which every visitor can add one wavelength.

Without WebGPU, without motion or without JavaScript the page is still complete. It speaks English and Chinese.

## Run it

You need [Bun](https://bun.sh) and Node 24.

```sh
bun install
bun run migrate:local   # makes the local database
bun dev
```

## How it is built

| Part                          | With                                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| Pages, rendered on the server | TanStack Start and Router, React 19, StyleX, Motion, Paraglide                                 |
| Glass and grains              | WebGPU through [vgpu](https://github.com/vercel-labs/vgpu), shaders in WGSL                    |
| API                           | Effect 4: one contract gives the server, the browser client and [`openapi.json`](openapi.json) |
| Data                          | Cloudflare D1                                                                                  |
| Runs on                       | Cloudflare Workers                                                                             |

```
src/domain/    what the page is about, as pure functions
src/content/   the projects and links
src/scene/     the two WebGPU scenes and when they run
src/ui/        what people see and touch
src/server/    the API
src/client/    the browser's side of the API
formal/        models of the protocols, for TLA+
openspec/      what the site must do, why it is built this way, and what is done
```

To add a project, edit [`src/content/projects.ts`](src/content/projects.ts). To change words, edit `messages/en.json` and `messages/zh.json`.

## How it is checked

Every scenario in [`openspec/`](openspec/) has a number, and at least one test with that number in its title. A script fails when one is missing.

| Command                                        | What it does                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `bun run check` `types` `knip` `deps` `copies` | Format, lint with types, dead code, layers, copied code                                                      |
| `bun run test:unit`                            | Pure functions, with examples and with [Tear](https://www.npmjs.com/package/@anomaly/tear)'s generated cases |
| `bun run test:worker`                          | The API and the database in the Workers runtime                                                              |
| `bun run test:browser`                         | Desktop and phone: use, accessibility, pictures, layout, policies                                            |
| `bun run test:graphics`                        | WebGPU, on a software renderer. Run it alone                                                                 |
| `bun run test:mutation`                        | Changes the code thousands of ways and expects a test to notice                                              |
| `bun run formal`                               | Walks every state of the protocols with TLA+                                                                 |
| `bun run test:model`                           | Runs the real store under simulated overlap                                                                  |
| `bun run test:gates`                           | Puts a fault into a copy of this repository for each gate and expects the gate to find it                    |

`CI passed` is the only check that a merge needs to wait for. It waits for all the others.

## Put it online

Nothing is deployed until you say so. The first time, by hand:

```sh
bunx cf auth login
bunx cf d1 create --name mysite              # note the ID that it prints
export D1_DATABASE_ID=…
bunx cf d1 migrations apply "$D1_DATABASE_ID"
bun run build && bunx cf deploy --prebuilt
```

Then let GitHub do it. In the repository's settings, under _Secrets and variables → Actions_:

| Name                                                  | Kind     | For                                                                                  |
| ----------------------------------------------------- | -------- | ------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`                                | secret   | Workers and D1, edit                                                                 |
| `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `SITE_URL` | variable | where to                                                                             |
| `DEPLOY_ENABLED` = `true`                             | variable | every merge to `main` goes to 10%, 50%, then all visitors, and back if a check fails |
| `PREVIEWS_ENABLED` = `true`, `PREVIEW_D1_DATABASE_ID` | variable | a site for each pull request, with a database of its own                             |
| `SYNC_ENABLED` = `true`                               | variable | a pull request each night with new contributions                                     |
| `RELEASES_ENABLED` = `true`                           | variable | a changelog and version numbers                                                      |

The last two also need _Actions → General → Allow GitHub Actions to create pull requests_.

If the site's address is not `https://markchu.work`, change `SITE_URL` in [`src/content/site.ts`](src/content/site.ts).

## Thanks

The glass began as vgpu's `glass-sculpture` example (MIT). Fonts: Mona Sans and Geist Mono (OFL).
