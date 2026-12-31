# Contributing

Thanks for looking. People and agents are equally welcome. If an agent does the work, point it at [AGENTS.md](AGENTS.md): it lists the files, the build, and the rules a change must keep.

## The most useful thing right now

**Run it on real devices.** Ogee has been tested on software renderers only. Open a scene or the demo site on your phone and file a [device report](https://github.com/alphaleapjasper/ogee/issues/new?template=device.yml). It takes two minutes.

## Setup

Node 20 or newer runs the compiler, CLI and most tests. There is nothing to install.

```
git clone https://github.com/alphaleapjasper/ogee && cd ogee
npm test                                          # core checks and fuzzing, about 20 s
node bin/ogee.js shot examples/town.og -t 0,1     # draws a PNG
```

| To change | You also need |
|---|---|
| `src/` | `npm i --prefix bench esbuild@0.28.2`, then `node dist.mjs` |
| `kernel/` | clang and wasm-ld, then `sh build.sh`. Finish with `sh test/checked.sh` |
| `src/gl.js` or anything visual | Playwright with Chromium, then `npm run test:browser` |

`dist/` is committed so that people can install from GitHub. Rebuild it in the same commit as the source.

## Pull requests

1. Open an issue first if you want to add a word to the language. Every word costs each agent tokens in every session, so the bar is high.
2. Add a test that fails without your change.
3. Run `npx prettier@3 --write .` for JavaScript and `clang-format -i kernel/*` for C.
4. Performance claims need numbers from the scripts in `bench/`: median of at least three runs, machine named, losses included.
5. No dependencies in the library, and no code, models or textures you cannot license under MIT.

By contributing you agree that your work is released under the [MIT licence](LICENSE).
