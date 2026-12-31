# Heliotrope

The personal site of Mark Chu, named after a flower that turns to the light.

![A flower made of dots, with the light on one side](public/share/en-orange.jpg)

It opens with one paragraph. The words in it can be played with: one opens a card with the projects, each as a drawing, one reads out the last weeks, one changes the light of the whole page.

Then comes the name, made of light, behind three pieces of glass that can be moved.

Below that: one line for each year, with a grain of light for each thing made, the latest posts from the blog as sheets of paper if there are any, a spectrum to which every visitor can add one colour, and a head made of dots.

Without WebGPU, without motion or without JavaScript the page is still complete. It speaks English and Chinese, and opens in the one that the browser prefers.

A link to it shows the same flower, turning after the light where films are allowed. The light has the colour that one of the visitors left, drawn by lot. `bun run share` makes these pictures and films, and `bun run icon` the icon.

The student card is a drawing, not a document: `bun run card` makes it.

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
| Pages, rendered on the server | TanStack Start and Router, React 19, StyleX, Motion, React Bits, Paraglide                     |
| Glass and grains              | WebGPU through [vgpu](https://github.com/vercel-labs/vgpu), shaders in WGSL                    |
| API                           | Effect 4: one contract gives the server, the browser client and [`openapi.json`](openapi.json) |
| Data                          | Cloudflare D1                                                                                  |
| Runs on                       | Cloudflare Workers                                                                             |

```
src/domain/    what the page is about, as pure functions
src/content/   the projects and links
src/scene/     the two WebGPU scenes and when they run
src/ui/        what people see and touch
src/bits/      components from React Bits, unchanged
src/server/    the API
src/client/    the browser's side of the API
formal/        models of the protocols, for TLA+
openspec/      what the site must do, why it is built this way, and what is done
```

To add a project, edit [`src/content/projects.ts`](src/content/projects.ts), and draw it in [`src/ui/figures.tsx`](src/ui/figures.tsx). To change words, edit `messages/en.json` and `messages/zh.json`, then run `bun run font:zh`: the Chinese font holds only the characters that the page says. To change the head at the end, replace `public/portrait.jpg`.

## How it is checked

Every scenario in [`openspec/`](openspec/) has a number, and at least one test with that number in its title. A script fails when one is missing.

| Command                                        | What it does                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `bun run check` `types` `knip` `deps` `copies` | Format, lint with types, dead code, layers, copied code                                                      |
| `bun run test:unit`                            | Pure functions, with examples and with [Tear](https://www.npmjs.com/package/@anomaly/tear)'s generated cases |
| `bun run test:worker`                          | The API and the database in the Workers runtime                                                              |
| `bun run test:browser`                         | Desktop and phone: use, accessibility, pictures, layout, policies                                            |
| `bun run test:graphics`                        | WebGPU, on a software renderer. Run it alone                                                                 |
| `bun run test:mutation`                        | Changes the code in over 800 ways and expects a test to notice                                               |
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
| `LIVE_HISTORY` = `true`                               | variable | the days on GitHub, new every ten minutes (see below)                                |
| `RELEASES_ENABLED` = `true`                           | variable | a changelog and version numbers                                                      |

The last one also needs _Actions → General → Allow GitHub Actions to create pull requests_.

The days on the page come from GitHub. The site asks for them every ten minutes with a token of yours, which only needs to read what is public: [make a fine-grained one](https://github.com/settings/personal-access-tokens/new) without any permissions, give it to the site with `bunx cf workers secrets update GITHUB_TOKEN`, and set `LIVE_HISTORY`. Until then the page shows the copy in `data/contributions.json`.

If the site's address is not `https://markchu.work`, change `SITE_URL` in [`src/content/site.ts`](src/content/site.ts).

## Thanks

The glass began as vgpu's `glass-sculpture` example (MIT). `DitherVeil`, `SpotlightCard`, `WakeSlider` and `Lanyard` are from [React Bits](https://reactbits.dev), under [their own licence](src/bits/README.md). The head is a picture from [Unsplash](https://unsplash.com/photos/). The crest belongs to Monash University, and is not covered by the licence of this repository. Fonts: Geist and Source Han Sans (OFL).
