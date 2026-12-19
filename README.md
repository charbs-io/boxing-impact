# Boxing Impact

[Try the live demo](https://impact.demos.charbs.io/)

Step through a boxing punch in 3D and see how skin, muscle and bone move. The animation shows simulated blood and injuries. It cannot predict or diagnose injury.

**Noncommercial use only for the bundled facial capture.** The [MIT licence](LICENSE) covers the code. The app and offline build include [Multiface](https://github.com/facebookresearch/multiface) data under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Switching off captured expressions leaves the data in the build. See [asset credits and terms](NOTICE.md).

## Run locally

Use Node.js 24 and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Press **Space** to throw a punch, **← / →** to step through it, **B** to change anatomy layers, and **N** to reset. Drag to orbit and scroll to zoom.

- `npm run build` creates `dist/index.html`. Open it directly to run offline.
- `npm run test:physics` checks the simulation and anatomy.
- `npm test` also builds and tests the offline page. Run `npx playwright install chromium` first if Chrome is unavailable.

GPT-6.3 Astra was used during development.
