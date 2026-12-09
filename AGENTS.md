# AGENTS.md

Guide for anyone, human or coding agent, who changes this repository.
Dotori 4Cut (도토리네컷) is a browser photo booth: webcam shots in a 4-cut layout, decorate, save.
Everything runs in the browser; photos never leave the device.

Read first: [`docs/architecture.md`](docs/architecture.md) (structure, store, owners, conventions)
and [`docs/user-flow.md`](docs/user-flow.md) (screens and the decisions behind them).

## Commands

```sh
npm ci            # install
npm run dev       # Vite dev server
npm run build     # type check (tsc -b) + production bundle
npm run lint      # oxlint
```

Before asking for review, `npm run build` and `npm run lint` must pass.

## Workflow: every change goes through a reviewed pull request

`main` is protected by a repository ruleset. Nobody, admins included, can push to it directly or merge without an approval.

1. **Branch from the latest `main`.** Name it `<type>/<short-topic>`: `feat/`, `fix/`, `docs/`, `chore/`, `deploy/`.
2. **Keep one topic per pull request.** Split unrelated changes.
3. **Open the pull request** with the template filled in. Title: `<area>: <what changed>`, in Korean or English (for example `꾸미기: 1x4 하단 문구 맞춤`).
4. **Get at least one approval from a teammate other than the author.** If you touch files another owner holds (see "Folder ownership" in `docs/architecture.md`), ask that owner to review.
5. **Address every review thread** with a fix or a reply. Pushing new commits dismisses earlier approvals, so the latest version is always the one approved.
6. **Merge only when** there is an approval, all threads are resolved and the `Workers Builds` check passes. Delete the branch after merging.

## Rules for coding agents

- Never push to `main`, merge a pull request, approve a pull request, or change repository settings or rulesets.
- Work on a branch and open a pull request; a human teammate reviews and merges it.
- When asked to review, leave comments only. Verify each claim against the code before writing it, give file and line, and say when something is a guess.
- Do not resolve review threads that someone else opened; reply and let them resolve it.
- Do not add AI attribution trailers (such as `Co-Authored-By`) to commits.
- Never commit secrets, `.env` files, API keys or local machine paths.
- Write Korean text (UI copy, issues, pull requests, commits, review comments) without the middle dot "·"; use commas, "와/과" or "또는" instead.

## Project rules that reviews check

- **Privacy.** No photo, video or frame ever leaves the browser: no uploads, no analytics on images, no remote image processing. A new network request (a model, a CDN file) must be named in the pull request description.
- **Brand character.** The orange felt squirrel (`public/brand/character.webp`, `face.webp`) is fixed. Do not redraw, restyle or replace it.
- **Visible changes need agreement.** For any UI, frame, sticker or copy change, put before and after screenshots (1280x800) in the pull request and get the team's OK before it merges.
- **Assets.** Images go in `public/` as WebP or PNG, as small as they can be. Generated art (for example Gemini) is said so in the pull request, with the model name. Fonts and third-party images need a license that allows it; add the license file.
- **Code conventions.** Follow "Conventions" in `docs/architecture.md`: Korean UI copy, no literal hex in components, transform and opacity animation only with reduced-motion support, visible focus on every control, TypeScript strict.
- **Shared files.** Changing `src/store/useApp.ts`, `src/lib/*` or `src/components/*` affects other screens: never rename or remove existing store keys, and ask the owner to review.
- **Dependencies.** Add packages with `npm i <pkg>`. Explain in the pull request why a new dependency is needed and what it adds to the bundle and the deploy.
- **Deploy.** Cloudflare Workers serves `dist/` as static assets, and a single file over 25 MiB fails the deploy.
