# Contributing to House builder

[Handoff](docs/HANDOFF.md) · [Architecture](docs/ARCHITECTURE.md) · [Testing](docs/TESTING.md)

## Local setup

Use Node.js 22.12 or newer, npm and a browser with WebGL 2. Install Google Chrome to run the automated browser suite.

```sh
git clone --branch build/house-builder https://github.com/brigdethe/housing.git
cd housing
npm ci
npm run dev
```

For an existing checkout, start in the repository root and skip the clone and directory change. `npm ci` installs from the lockfile and replaces the existing dependency directory. The dev server prints the address to open. No account, secrets or database setup is required.

## Make a change

1. Check `git status -sb` and start a topic branch from the intended baseline. The integrated editor is on `build/house-builder`.
2. Find the affected code in the [module map](docs/ARCHITECTURE.md#code-map). Reproduce the issue with a small house and add a focused test.
3. For a design edit, check undo, redo, file round trips and invalid inputs. For a view change, check switching to Flat, resizing and keyboard and touch controls.
4. Run the [verification commands](docs/TESTING.md#full-check) and `git diff --check`. Describe any checks you could not run.
5. Update the relevant guide when controls, constraints or file fields change. Record significant design choices under [docs/decisions](docs/README.md#why-the-editor-behaves-this-way).

Include the user-visible change, reproduction steps and test results in the handoff. For a rendering change, compare the same house and camera angle before and after. Keep personal exports, screenshots containing private plans and generated build output out of commits.

## Preview and static hosting

Pushes to `build/house-builder` run [the Pages workflow](.github/workflows/pages.yml). It installs the locked packages, runs the unit tests, builds the editor and publishes only `dist/` to [GitHub Pages](https://brigdethe.github.io/housing/). To redeploy the same revision, use **Actions → Publish house builder → Run workflow** on the default branch.

```sh
npm run build
npm run preview
```

Preview serves the last build. Rebuild after changing source. To host the app, publish the **contents** of `dist/` to a static site. [Vite](vite.config.js) uses relative asset URLs. Keep a trailing slash on a folder address such as `/house/`. Opening the HTML directly from disk can block module loading.

Changing protocol, hostname or port changes the browser storage origin. Before moving a user to a new origin, have them save a copy and reopen it at the new address. The hosted editor and the local preview keep separate autosaves.
