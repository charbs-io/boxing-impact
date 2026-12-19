# Boxing Impact

Step through a boxing punch in 3D and see how skin, muscle and bone move. The animation shows simulated blood and injuries. It cannot predict or diagnose injury.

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

[MIT licence](LICENSE) · [Asset credits and terms](NOTICE.md)
