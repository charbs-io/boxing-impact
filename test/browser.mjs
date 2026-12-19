import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
const url = new URL("../dist/index.html", import.meta.url).href;
const view = { width: 1120, height: 760 };
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch({ headless: true })
    : await chromium.launch({
        channel: existsSync(chromium.executablePath()) ? undefined : "chrome",
        headless: true,
        args: ["--enable-unsafe-swiftshader"],
      });
const errors = [];
function watch(page) {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push("Network dependency " + r.url());
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 500));
  });
  page.setDefaultTimeout(15000);
}
try {
  const page = await browser.newPage({ viewport: view, offline: true, reducedMotion: "reduce" });
  watch(page);
  const loc = (s) => page.locator(s);
  const click = (s) => loc(s).click();
  const key = (s) => page.keyboard.press(s);
  const ms = async () => +(await loc("#timeline").inputValue());
  const duration = async () => parseInt(await loc("#duration").textContent(), 10);
  const text = (s) => loc(s).innerText();
  const pressed = (s) => loc(s).getAttribute("aria-pressed");
  const menu = async (id, list, k) => {
    await click("#" + id);
    await click("#" + list + " button:nth-child(" + k + ")");
  };
  const loaded = () => page.waitForSelector("#app:not(.waiting)");
  const frame = async (height = 469) => {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return page.screenshot({ clip: { x: 265, y: 94, width: 583, height } });
  };
  const seek = async (m) =>
    loc("#timeline").evaluate((timeline, t) => {
      timeline.valueAsNumber = t;
      timeline.dispatchEvent(new Event("input", { bubbles: true }));
    }, m);
  const ready = async () => {
    await page.waitForSelector("#status", { state: "detached", timeout: 50000 });
    await loaded();
    assert.deepEqual(errors, []);
  };
  await page.goto(url);
  await ready();
  assert.equal(await ms(), -80);
  assert.equal(await text("#hits"), "0 hits");
  const initial = await frame();
  assert(initial.length > 36000, "Portrait did not render");
  assert(await loc("#expressions").isChecked());
  const credits = await loc("#credits").textContent();
  assert.equal(await pressed("#captured"), "true");
  assert.match(await loc("#references").textContent(), /noncommercial use only/i);
  for (const term of [
    "Multiface",
    "Meta Platforms",
    "CC BY-NC 4.0",
    "Attribution-NonCommercial 4.0 International",
    "Lee Perry-Smith",
    "CC BY 3.0",
    "Uses Separable SSS. Copyright (C) 2011 by Jorge Jimenez and Diego Gutierrez.",
    "BodyParts3D",
    "MARGO",
    "CC BY 4.0",
    "three.js authors",
    "Inter Project Authors",
    "Barlow Project Authors",
    "MIT License",
  ]) {
    assert(credits.includes(term), "Missing notice for " + term);
  }
  const hookTime = await duration();
  assert.equal(await text("#targets [aria-pressed=true] span"), "Cheek");
  assert(hookTime >= 24 && hookTime <= 36, "default hook release in ms");
  await menu("speed", "speeds", 1);
  await click("#punch");
  await page.waitForFunction(() => document.querySelector("#timeline").valueAsNumber >= -77);
  await key("Space");
  assert((await ms()) >= -77 && (await ms()) < -56, "extreme slow motion");
  await key("c");
  const peak = await ms();
  assert.equal(peak, 8, "peak load of the opening cheek hook");
  await click("#prev");
  assert.equal(await ms(), peak - 1);
  await key("ArrowRight");
  assert.equal(await ms(), peak);
  const solid = await frame();
  assert(!solid.equals(initial));

  const subject = async () => {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return page.screenshot({ clip: { x: 303, y: 132, width: 465, height: 408 } });
  };
  const jump = (i) => click("#moments button:nth-child(" + i + ")");
  const skin = (i) => click("#skinCompare button:nth-child(" + i + ")");
  await click("#review");
  assert.equal(await text("#glove span"), "Ghost");
  assert.equal(await text("#speed span"), "0.05×");
  assert.equal(await text("#phase"), "Peak load");
  assert.equal(await text("#loadValue"), "100%");
  const loadNote = await text("#momentNote");
  assert.match(loadNote, /15\.6 mm/);
  assert.deepEqual(await loc("#moments small").allTextContents(), [
    "+8 ms",
    "+28 ms",
    "+102 ms",
    "+320 ms",
  ]);
  const mapped = await subject();
  await click("#studyMap");
  const bare = await subject();
  assert(!mapped.equals(bare), "no contact field on loaded tissue");
  await click("#studyMap");
  assert(mapped.equals(await subject()), "pressure field changed after toggling");
  await loc("#chartTime").focus();
  await key("ArrowRight");
  assert.equal(await ms(), peak + 1);
  assert.equal(await text("#phase"), "Unloading");
  assert.equal(await text("#momentNote"), loadNote);
  assert.equal(await loc("#moments [aria-pressed=true]").count(), 0);
  await key("ArrowLeft");
  assert(mapped.equals(await subject()), "pressure field changed after reverse scrubbing");
  await jump(2);
  assert.equal(await ms(), hookTime);
  assert.equal(await text("#phase"), "Release");
  assert.equal(await text("#loadValue"), "0%");
  await loc("#headPath").waitFor();
  await menu("type", "types", 1);
  await loaded();
  assert.equal(await ms(), await duration(), "changing punch lost the release marker");
  assert((await ms()) < hookTime);

  await page.evaluate(() => {
    document.querySelector("#types button:nth-child(2)").click();
    document.querySelector("#moments button:first-child").click();
  });
  await loaded();
  assert.equal(await text("#phase"), "Peak load");
  assert.equal(await text("#loadValue"), "100%");
  await seek(47);
  await menu("type", "types", 3);
  await loaded();
  assert.equal(await ms(), 47, "a manually scrubbed time moved to a different frame");
  await jump(3);
  assert.equal(await text("#turnValue"), "77°");
  assert.match(await text("#momentNote"), /74 ms after release/);
  await key("t");
  await loc("#headPath").waitFor({ state: "hidden" });
  await key("t");
  await loc("#headPath").waitFor();
  await jump(4);
  assert.equal(await ms(), 320);
  assert.equal(await pressed("#skinCompare button:nth-child(2)"), "true");
  const currentSkin = await subject();
  await skin(1);
  const freshSkin = await subject();
  await skin(3);
  const laterSkin = await subject();
  assert(
    !freshSkin.equals(currentSkin) &&
      !currentSkin.equals(laterSkin) &&
      !freshSkin.equals(laterSkin),
  );
  await click("#punch");
  await seek(320);
  assert.equal(await text("#hits"), "1 hit");
  assert(currentSkin.equals(await subject()), "study replay changed the history or preview");
  await key("Escape");
  assert.equal(await ms(), peak);
  assert.equal(await text("#speed span"), "0.005×");
  assert.equal(await text("#glove span"), "Glove");
  assert(solid.equals(await frame()), "closing the review changed the underlying take");
  console.log(
    "Passed pressure guides, fine scrub, measured recoil, skin comparison and review exit.",
  );
  await key("g");
  const ghost = await frame();
  assert(!solid.equals(ghost));
  await key("Shift+ArrowRight");
  assert(!ghost.equals(await frame()));
  await key("Shift+ArrowLeft");
  assert(ghost.equals(await frame()), "reversing a compressed glove changed the pose");
  await key("g");
  assert(!ghost.equals(await frame()));
  await seek(72);
  const spray = await frame();
  await seek(151);
  await seek(72);
  assert(spray.equals(await frame()), "spray or hair changed after reversal");
  await click("#help");
  assert(await loc("#panel").isVisible());
  await loc("#spray").uncheck();
  await key("Escape");
  assert(!spray.equals(await frame()));
  await click("#help");
  await loc("#spray").check();
  await loc("#damage").uncheck();
  await loc("#adaptive").uncheck();
  await click("#panel button");
  assert(!spray.equals(await frame()));
  await click("#help");
  await loc("#damage").check();
  await loc("#adaptive").check();
  await click("#panel button");
  assert(spray.equals(await frame()), "toggling effects must preserve the original shot");
  const looks = [spray];
  for (let i = 0; i < 2; i++) {
    await key("v");
    const next = await frame();
    assert(
      looks.every((png) => !png.equals(next)),
      "identical lighting modes",
    );
    looks.push(next);
  }
  await key("v");
  assert(spray.equals(await frame()));
  await key("t");
  assert.equal(await pressed("#stable"), "true");
  const stable = await frame();
  assert(!stable.equals(spray));
  await page.mouse.move(510, 270);
  await page.mouse.down();
  await page.mouse.move(829, 362, { steps: 9 });
  await page.mouse.up();
  assert(!stable.equals(await frame()), "orbit did not change the view");
  await key("r");
  assert.equal(await pressed("#stable"), "false");
  assert(spray.equals(await frame()));
  await page.mouse.dblclick(458, 320);
  assert(!spray.equals(await frame()));
  await key("i");
  assert.equal(await ms(), -8);
  assert.equal(await text("#speed span"), "0.01×");
  assert.equal(await pressed("#stable"), "true");
  await key("c");
  await key("g");
  const faces = [];
  for (let i = 1; i <= 5; i++) {
    await key(String(i));
    await loaded();
    assert.equal(await ms(), peak, "paused comparisons must keep the timeline position");
    const face = await frame();
    assert(faces.every((png) => !png.equals(face)));
    faces.push(face);
  }
  await key("r");
  await key("g");
  await key("s");
  await loaded();
  assert.equal(await text("#side span"), "Left");
  await loc("#type").focus();
  await key("ArrowDown");
  await key("Home");
  await key("Enter");
  await loaded();
  assert.equal(await text("#type span"), "Jab");
  const jab = await duration();
  assert(jab < 20);
  await menu("type", "types", 4);
  await key("c");
  await loaded();
  assert((await duration()) > 2 * jab);
  assert((await ms()) > 10);
  await loc("#strength").focus();
  await key("Home");
  await loaded();
  assert.equal(await text("#percent"), "10%");
  const soft = await duration();
  await key("End");
  await loaded();
  assert((await duration()) > soft);
  await loc("#strength").blur();

  await page.evaluate(() => {
    const targets = document.querySelectorAll("#targets button");
    for (const j of [3, 2, 0, 1, 3, 2]) targets[j].click();
    document.getElementById("contact").click();
  });
  await loaded();
  assert.equal(await text("#targets [aria-pressed=true] span"), "Nose");
  assert((await ms()) > 10 && (await ms()) < (await duration()));
  assert.equal(await text("#hits"), "1 hit");
  console.log("Passed effects, orbit, appearance, five contact regions and worker selection.");
  await seek(320);
  const one = await frame();
  await key("p");
  await seek(320);
  assert.equal(await text("#hits"), "1 hit");
  assert(one.equals(await frame()), "replay accumulated damage");

  await menu("speed", "speeds", 8);
  await key("p");
  await page.waitForFunction(() => document.querySelector("#timeline").valueAsNumber >= 32);
  await seek(320);
  assert.equal(await text("#hits"), "1 hit");
  assert(one.equals(await frame()), "fast playback changed the held frame");
  await menu("speed", "speeds", 2);
  await click("#punch");
  await loaded();
  await seek(320);
  assert.equal(await text("#hits"), "2 hits");
  assert(!one.equals(await frame()), "second hit did not alter the portrait");
  await click("#loop");
  assert.equal(await pressed("#loop"), "true");
  await seek(320);
  assert.equal(await text("#hits"), "2 hits");
  await key("n");
  assert.equal(await pressed("#loop"), "false");
  assert.equal(await text("#hits"), "0 hits");
  await menu("speed", "speeds", 9);
  assert.equal(await text("#speed span"), "Ramp");
  await menu("speed", "speeds", 8);
  await key("m");
  assert.equal(await pressed("#sound"), "true");
  await key("m");
  await key("a");
  await page.waitForFunction(() => parseInt(document.getElementById("hits").textContent) >= 4);
  await key("Space");
  await loaded();
  assert.equal(await pressed("#auto"), "true");
  await key("n");
  assert.equal(await pressed("#auto"), "false");
  await key("h");
  assert(!(await loc("#punch").isVisible()));
  await key("Escape");
  assert(await loc("#punch").isVisible());
  console.log("Passed replay, accumulation, sound control, reset and auto combinations.");
  const sizes = [
    [1440, 900],
    [1280, 720],
    [1120, 700],
    [1000, 720],
    [820, 1180],
    [768, 640],
    [688, 563],
    [912, 437],
    [684, 375],
    [430, 922],
    [390, 844],
    [375, 667],
    [360, 700],
    [320, 568],
    [320, 366],
  ];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const issues = await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            const boxes = Array.from(
              document.querySelectorAll(
                "button:not(dialog button), input[type=range],.subtitle,h1",
              ),
            )
              .filter((o) => o.offsetWidth && o.offsetHeight)
              .map((o) => [o.id || o.textContent.trim().slice(0, 10), o.getBoundingClientRect()]);
            const errors = [];
            for (const [id, a] of boxes) {
              if (
                a.left < -0.1 ||
                a.top < -0.1 ||
                a.right > innerWidth + 0.1 ||
                a.bottom > innerHeight + 0.1
              )
                errors.push(id + " overflows");
              for (const [i, b] of boxes)
                if (
                  a !== b &&
                  a.x < b.x &&
                  a.right > b.left + 0.1 &&
                  Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.2
                )
                  errors.push(id + " overlaps " + i);
            }
            resolve(errors);
          }),
        ),
    );
    assert.deepEqual(issues, [], width + " x " + height + " " + issues.join(", "));
    if (width === 390 || (width === 320 && height === 568) || width === 912) {
      for (const btn of ["glove", "type", "look", "camera", "speed"]) {
        await click("#" + btn);
        const list = await loc("#" + btn).getAttribute("aria-controls");
        const box = await loc("#" + list).boundingBox();
        assert(
          box &&
            box.x > -0.5 &&
            box.y > -0.5 &&
            box.x + box.width <= width + 0.5 &&
            box.y + box.height <= height + 0.5,
          btn + " menu outside " + width + "x" + height + " " + JSON.stringify(box),
        );
        await key("Escape");
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await menu("camera", "views", 7);
  await click("#contact");
  assert((await ms()) > 0);
  await menu("glove", "visibility", 1);
  assert.equal(await text("#glove span"), "Glove");
  await menu("camera", "views", 8);
  assert.equal(await ms(), -8);
  assert.equal(await pressed("#stable"), "true");
  assert.equal(await text("#glove span"), "Ghost");
  await menu("camera", "views", 9);
  assert.equal(await ms(), 88);
  assert.equal(await text("#glove span"), "Hidden");
  assert(await loc("#compare").isVisible());
  await click("#original");
  assert(!(await loc("#expressions").isChecked()));
  await page.setViewportSize(view);
  await page.goto(url + "#reaction");
  await loc('#captured[aria-pressed="true"]').waitFor();
  await loaded();
  assert.equal(await ms(), 88);

  const faceFrame = () => frame(450);
  const captured = await faceFrame();
  const hits = await text("#hits");
  await key("e");
  assert.equal(await pressed("#original"), "true");
  assert(!captured.equals(await faceFrame()), "comparison left the rendered expression unchanged");
  await click("#captured");
  assert.equal(await ms(), 88);
  assert.equal(await text("#hits"), hits);
  assert(captured.equals(await faceFrame()), "switching expressions changed the take");
  await seek(-80);
  const stance = await faceFrame();
  await key("e");
  assert(stance.equals(await faceFrame()), "captured movements changed the resting boxer");
  await key("e");
  await seek(88);
  assert(captured.equals(await faceFrame()), "scrubbing changed the expression");
  console.log("Passed facial response, same-frame comparison and rest identity.");
  await page.goto(url + "#deformation");
  await loaded();
  assert.equal(await ms(), 20);
  assert.equal(await pressed("#targets button:nth-child(2)"), "true");
  assert.equal(await pressed("#stable"), "true");
  assert.equal(await text("#glove span"), "Hidden");
  assert.equal(await text("#speed span"), "0.025×");
  assert(!(await loc("#compare").isVisible()));
  const lag = await faceFrame();
  await seek(45);
  assert(!lag.equals(await faceFrame()));
  await seek(20);
  assert(lag.equals(await faceFrame()), "sliding skin changed after a reverse seek");
  await page.goto(url + "?ms=37#deformation");
  await ready();
  assert.equal(await ms(), 37);
  await menu("camera", "views", 2);
  await seek(14);
  await menu("camera", "views", 10);
  assert.equal(await ms(), 14);
  assert.equal(await text("#glove span"), "Hidden");
  await page.goto(url + "?ms=78#recoil");
  await ready();
  assert.equal(await ms(), 78);
  assert.equal(await pressed("#stable"), "false");
  assert.equal(await text("#glove span"), "Glove");
  assert.equal(await text("#speed span"), "0.05×");
  assert.equal(await text("#targets [aria-pressed=true] span"), "Cheek");
  const profile = await faceFrame();
  await seek(52);
  assert(!profile.equals(await faceFrame()));
  await seek(78);
  assert(profile.equals(await faceFrame()), "the late turn changed after a reverse seek");
  await page.goto(url + "?strength=100&ms=87#recoil");
  await ready();
  assert.equal(await ms(), 87);
  assert.equal(await loc("#strength").inputValue(), "100");
  assert.equal(await duration(), 31);
  const neck = await frame();
  await seek(145);
  assert(!neck.equals(await frame()));
  await seek(87);
  assert(neck.equals(await frame()), "the shoulder pose changed after a reverse seek");
  console.log("Passed isolated deformation, recoil and full-strength turn links.");
  await page.goto(url + "#hair");
  await ready();
  assert.equal(await ms(), 36);
  assert.equal(await text("#type span"), "Overhand");
  const wet = await frame();
  await seek(81);
  assert(!wet.equals(await frame()));
  await seek(36);
  assert(wet.equals(await frame()), "hair close-up changed on reverse playback");
  await key("w");
  assert.equal(await ms(), -8);
  await key("r");
  assert.equal(await pressed("#stable"), "false");
  await page.goto(url + "#uppercut");
  await page.waitForFunction(() =>
    document.getElementById("type").textContent.includes("Uppercut"),
  );
  await loaded();
  assert.equal(await ms(), -24);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url + "#anatomy");
  await page.reload();
  await ready();
  assert.equal(await pressed('[data-depth="2"]'), "true");
  assert.equal(await pressed('[data-half="1"]'), "true");
  assert.equal(await text("#speed span"), "0.01×");
  assert(await loc("#upperGuard").isChecked());
  await key("g");
  await seek(-80);
  await page.mouse.click(738, 552);
  assert.match(await text("#structureName"), /Orbicularis oris/i);
  assert.equal(await text("#displacement"), "0.0 mm");
  await click("#contact");
  await frame();
  const initialShift = await text("#displacement");
  assert(parseFloat(initialShift) > 0.2);
  const components = () =>
    loc(".axes dd").evaluateAll((nodes) => nodes.map((el) => parseFloat(el.textContent)));
  const verifyAxes = async () => {
    const values = await components();
    const length = Math.hypot(...values);
    const magnitude = parseFloat(await text("#displacement"));
    assert(
      Math.abs(length - magnitude) <= 0.14,
      "inconsistent skull frame " + values + " / " + magnitude,
    );
    return values;
  };
  const atContact = await verifyAxes();
  await click("#direction summary");
  assert.deepEqual(await verifyAxes(), atContact);
  await menu("camera", "views", 3);
  await frame();
  assert.deepEqual(await verifyAxes(), atContact);
  await menu("camera", "views", 2);
  await frame();
  await page.setViewportSize({ width: 390, height: 844 });
  await loc("#layers").waitFor({ state: "hidden" });
  assert(await loc("#profile").isVisible());
  assert.deepEqual(await verifyAxes(), atContact);
  await page.setViewportSize({ width: 1440, height: 900 });
  await click("#anatomy");
  await frame();
  const pin = await loc("#selectedPoint").boundingBox();
  assert(pin && pin.x > 716 && pin.x < 771 && pin.y > 515 && pin.y < 585);
  const surrounding = await frame();
  await click("#motionMap");
  assert.equal(await text("#displacement"), initialShift);
  assert(!surrounding.equals(await frame()), "motion map should change the exposed tissue");
  await click("#motionMap");
  assert(surrounding.equals(await frame()), "motion map must not edit the underlying pose");
  await click("#isolate");
  assert.equal(await pressed("#isolate"), "true");
  assert.equal(await text("#displacement"), initialShift);
  assert(!surrounding.equals(await frame()));
  await click("#isolate");
  assert(surrounding.equals(await frame()));
  await seek(54);
  await verifyAxes();
  await seek(-80);
  assert.equal(await text("#displacement"), "0.0 mm");
  assert.deepEqual(await components(), [0, 0, 0]);
  await click('[data-depth="3"]');
  await click('[data-half="0"]');
  const mouthguard = await frame();
  await key("u");
  await loaded();
  assert(!(await loc("#guardSetting").isChecked()));
  assert(!mouthguard.equals(await frame()));
  await key("u");
  await loaded();
  assert(mouthguard.equals(await frame()));
  await page.mouse.click(756, 597);
  assert.match(await text("#structureName"), /lower|mandible/i);
  await seek(47);
  assert(parseFloat(await text("#displacement")) > 1);
  await verifyAxes();
  await click('[data-depth="1"]');
  await click('[data-half="-1"]');
  const left = await frame();
  await click('[data-half="1"]');
  assert(!left.equals(await frame()));
  await click("#atlasNotes");
  assert(await loc("#references").evaluate((el) => el.open));
  await key("Escape");
  await key("b");
  assert.equal(await pressed('[data-depth="0"]'), "true");
  await key("n");
  await key("r");
  await key("g");
  await frame();
  const focused = await page.screenshot();
  await click("#help");
  await loc("#lens").uncheck();
  await click("#panel button");
  await frame();
  assert(!focused.equals(await page.screenshot()));
  console.log(
    "Passed anatomy registration, isolation, layer switching, guard toggle, jaw and focus.",
  );
  await menu("speed", "speeds", 8);
  const beforeAuto = await loc("#strength").inputValue();
  const startingSide = await loc("#side").getAttribute("aria-label");
  await click("#count");
  await loc("#roundSize").fill("3");
  await click('[data-tempo="0"]');
  assert.equal(await pressed('[data-tempo="0"]'), "true");
  await click("#startBatch");
  await page.waitForFunction(
    () =>
      document.querySelector("#auto").getAttribute("aria-pressed") === "false" &&
      document.querySelector("#hits").textContent === "3 hits",
    null,
    { timeout: 45000 },
  );
  assert.equal(await ms(), 320);
  assert.equal(await text("#count"), "×3");
  await key("n");
  await loaded();
  assert.equal(await loc("#strength").inputValue(), beforeAuto);
  assert.equal(await loc("#side").getAttribute("aria-label"), startingSide);
  assert.equal(await text("#hits"), "0 hits");
  await click("#count");
  await loc("#roundSize").fill("1");
  await loc("#roundSize").press("Enter");
  await page.waitForFunction(
    () =>
      document.querySelector("#auto").getAttribute("aria-pressed") === "false" &&
      document.querySelector("#timeline").value === "320",
  );
  assert.equal(await text("#hits"), "1 hit");
  await click("#count");
  await click('[data-count="0"]');
  await click('[data-tempo="2"]');
  assert.equal(await pressed('[data-tempo="2"]'), "true");
  await click("#startBatch");
  assert.equal(await pressed("#auto"), "true");
  assert.match(await text("#count"), /∞/);
  await click("#auto");
  await loaded();
  assert.equal(await pressed("#auto"), "false");
  await key("n");
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [button, id] of [
      ["#count", "#sequence"],
      ["#anatomy", "#layers"],
    ]) {
      await click(button);
      const box = await loc(id).boundingBox();
      assert(
        box &&
          box.x >= -0.5 &&
          box.y >= -0.5 &&
          box.x + box.width <= width + 0.5 &&
          box.y + box.height <= height + 0.5,
        id + " outside " + width + " × " + height + " " + JSON.stringify(box),
      );
      await key("Escape");
    }
  }
  console.log("Passed custom count, finite and continuous play, and compact popovers.");
  await page.goto(url + "#combo");
  await page.waitForFunction(() => document.getElementById("count").textContent.includes("/6"));
  await page.waitForFunction(
    () => document.getElementById("auto").getAttribute("aria-pressed") === "false",
    null,
    { timeout: 60000 },
  );
  assert.equal(await text("#hits"), "6 hits");
  assert.equal(await ms(), 320);
  console.log("Passed six-punch deep link.");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url + "#flurry");
  await page.waitForFunction(
    () =>
      document.getElementById("hits").textContent === "8 hits" &&
      document.getElementById("auto").getAttribute("aria-pressed") === "false",
    null,
    { timeout: 60000 },
  );
  assert.equal(await text("#speed span"), "1×");
  assert.equal(await pressed('[data-tempo="2"]'), "true");
  const getLayer = async (hash, depth) => {
    await page.goto(url + "#" + hash);
    await page.waitForSelector('[data-depth="' + depth + '"][aria-pressed=true]');
    await ready();
    assert.equal(await text("#speed span"), "0.01×");
    assert.equal(await pressed('[data-half="0"]'), "true");
    assert(!(await loc("#upperGuard").isChecked()));
  };
  const find = async (label) => {
    await loc("#findPart").selectOption({ label });
    assert.equal(await text("#structureName"), label);
  };
  const options = () => loc("#findPart optgroup option").count();
  await getLayer("skull", 3);
  assert.equal(await text("#look span"), "Studio");
  assert(!(await loc("#cameraHelp").isVisible()), "camera hint over the cervical spine");
  const oblique = await frame();
  await menu("camera", "views", 2);
  assert(!oblique.equals(await frame()), "front and oblique views should differ");
  await menu("camera", "views", 1);
  assert(oblique.equals(await frame()), "lost the three-quarter study camera");
  await click("#anatomy");
  assert.equal(await text("#hits"), "0 hits", "old hits persisted across deep links");
  assert.equal(await options(), 58);
  await find("Mandible");
  assert.match(await text("#structureType"), /52748/);
  const whole = await frame();
  await click("#isolate");
  assert(!whole.equals(await frame()));
  await seek(52);
  assert(parseFloat(await text("#displacement")) > 1);
  await seek(-80);
  await click("#isolate");
  assert(whole.equals(await frame()), "mandible did not return to rest");
  await getLayer("fracture", 3);
  assert.equal(await loc("#boneStudy").inputValue(), "3");
  assert.match(await text("#studyStatus"), /illustration/i);
  const timeOfFracture = await ms();
  const openArch = await frame();
  await seek(-80);
  assert(!openArch.equals(await frame()));
  await seek(timeOfFracture);
  assert(openArch.equals(await frame()), "arch changed after reversing");
  await loc("#boneStudy").selectOption("5");
  assert.equal(await ms(), -80);
  assert.match(await text("#studyStatus"), /standalone/i);
  for (const pattern of ["2", "4", "0", "1"]) {
    await loc("#boneStudy").selectOption(pattern);
    await frame();
    assert.equal(await loc("#boneStudy").inputValue(), pattern);
  }
  await getLayer("vessels", 4);
  assert.equal(await options(), 50);
  await click('[data-network="1"]');
  assert.equal(await options(), 28);
  await find("Left facial vein");
  assert.equal(await pressed("#isolate"), "true");
  const vein = await frame();
  await seek(27);
  assert(!vein.equals(await frame()));
  await seek(-80);
  assert(vein.equals(await frame()));
  await click('[data-network="2"]');
  assert.equal(await options(), 22);
  const vessels = await frame();
  await loc("#vascularContext").check();

  assert.equal(await options(), 22 + 89 + 2);
  assert(!vessels.equals(await frame()));
  await loc("#motionMap").check();
  await getLayer("muscles", 2);
  assert(!(await loc("#motionMap").isChecked()));
  assert.equal(await options(), 89 + 2);
  await find("Right semispinalis capitis");
  assert.match(await text("#structureType"), /22876/);
  await find("Palpebral part of right orbicularis oculi");
  assert.match(await text("#structureType"), /46785/);
  assert.match(await loc("#structureType").getAttribute("title"), /46782\.obj/);
  await find("Superficial part of left masseter");
  assert.match(await text("#structureType"), /49002/);
  assert.match(await loc("#structureType").getAttribute("title"), /49005\.obj/);
  await getLayer("tissue", 1);
  assert.equal(await options(), 89 + 2 + 22 + 13);
  await getLayer("deep-fat", 5);
  assert.equal(await options(), 13);
  await find("Deep central forehead fat");
  assert.equal(await pressed("#isolate"), "true");
  await getLayer("vessels", 4);
  assert.equal(await options(), 50);
  assert.equal(await pressed('[data-network="0"]'), "true");
  assert(!(await loc("#vascularContext").isChecked()));
  await page.setViewportSize({ width: 390, height: 844 });
  await loc("#layers").waitFor({ state: "hidden" });
  console.log(
    "Passed flurry, bone selection, fracture timing, vessel filters and deep-fat controls.",
  );
  await page.goto(url + "#breakdown");
  await loc("#app.reviewing:not(.waiting)").waitFor();
  const chart = await loc("#chartTime").boundingBox();
  assert(chart && chart.height >= 40, "missing tall-phone chart");
  await page.mouse.click(chart.x + chart.width * 0.5, chart.y + chart.height * 0.5);
  assert(Math.abs((await ms()) - 70) <= 1);
  await jump(4);
  assert.equal(await text("#hits"), "1 hit");
  assert(await loc("#skinCompare").isVisible());
  await key("k");
  await key("End");
  await click("#reviewHit");
  assert.equal(await ms(), peak);
  await key("k");
  assert.equal(await ms(), 320);
  await page.setViewportSize(view);
  await key("d");
  assert.match(await text("#findings"), /cheek/);
  assert.match(await text("#headMotion"), /77° at \+102 ms/);
  await click("#help");
  await loc("#damage").uncheck();
  await key("Escape");
  assert.match(await text("#examSummary"), /effects are off/);
  assert.equal(await loc("#examPins b").count(), 0);
  await key("k");
  await jump(4);
  assert(!(await loc("#skinCompare").isVisible()));
  await key("k");
  await click("#help");
  await loc("#damage").check();
  await key("Escape");
  await key("n");
  await loaded();
  await key("d");
  assert.match(await text("#examSummary"), /No distinct marks/);
  assert(!(await loc("#headMotion").isVisible()));
  await key("d");
  await page.evaluate(() => {
    document.querySelector("#types button:nth-child(4)").click();
    document.querySelector("#demo").click();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  await loaded();
  assert(!(await loc("#caption").isVisible()), "demo started after being cancelled while loading");
  await menu("type", "types", 3);
  await loaded();
  await key("o");
  await loc("#app.touring").waitFor();
  await page.waitForFunction(() =>
    document.querySelector("#caption strong").textContent.startsWith("Peak load"),
  );
  assert.equal(await ms(), peak);
  await click("#stopDemo");
  assert.equal(await ms(), peak);
  assert.equal(await text("#hits"), "1 hit");
  assert.equal(await text("#glove span"), "Glove");
  assert(!(await loc("#caption").isVisible()));
  console.log(
    "Passed mobile breakdown, first-hit exam, disabled skin effects and demo cancellation.",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed offline packaging, shortcuts, deep links and",
    sizes.length,
    "viewport sizes.",
  );
  await page.close();

  const live = await browser.newPage({
    viewport: view,
    offline: true,
    reducedMotion: "no-preference",
  });
  watch(live);
  await live.goto(url);
  await live.waitForSelector("#status", { state: "detached", timeout: 50000 });
  await live.locator("#help").click();
  await live.locator("#adaptive").uncheck();
  await live.locator("#spray").uncheck();
  await live.keyboard.press("Escape");
  const samples = await live.evaluate(async () => {
    const canvas = document.getElementById("sculpt");
    const strip = document.createElement("canvas");
    strip.width = 110;
    strip.height = 48;
    const ctx = strip.getContext("2d", { willReadFrequently: true });
    const times = [];
    let reference;
    document.getElementById("punch").click();
    for (let i = 0; i < 600; i++) {
      await new Promise(requestAnimationFrame);
      const ms = document.getElementById("timeline").valueAsNumber;
      ctx.drawImage(
        canvas,
        Math.round(canvas.width * 0.093),
        Math.round(canvas.height * 0.14),
        110,
        48,
        0,
        0,
        110,
        48,
      );
      const rgba = ctx.getImageData(0, 0, 110, 48).data;
      if (!reference) reference = rgba;
      if (rgba.some((v, j) => v !== reference[j])) throw Error("Arena shifted at " + ms + " ms");
      times.push(ms);
      if (ms > 140) break;
    }
    if (!reference.some((v, i) => i % 4 === 1 && v > 90))
      throw Error("Failed to read the arena lights");
    return times;
  });
  assert(
    samples.some((t) => t < -45) &&
      samples.some((t) => t > 0 && t < 28) &&
      samples.some((t) => t > 140),
  );
  console.log(
    "Verified stationary arena lighting through",
    samples.length,
    "motion-enabled frames.",
  );
  await live.close();
  const fallback = await browser.newPage({
    viewport: { width: 680, height: 540 },
    offline: true,
    reducedMotion: "reduce",
    hasTouch: true,
  });
  watch(fallback);
  await fallback.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw Error("Local workers blocked");
      }
    };
  });
  await fallback.goto(url + "#inspect");
  await fallback.waitForSelector("#status", { state: "detached", timeout: 50000 });
  await fallback.keyboard.press("c");
  const timeline = fallback.locator("#timeline");
  assert(+(await timeline.inputValue()) > 0);
  await fallback.setViewportSize({ width: 390, height: 844 });
  await fallback.goto(url + "#breakdown");
  await fallback.locator("#app.reviewing:not(.waiting)").waitFor();
  await fallback.locator("#chartTime").tap();
  assert(Math.abs(+(await timeline.inputValue()) - 70) <= 1);
  await fallback.locator("#moments button:nth-child(2)").tap();
  assert.equal(+(await timeline.inputValue()), hookTime);
  await fallback.locator("#moments button:nth-child(4)").tap();
  await fallback.locator("#skinCompare button:nth-child(3)").tap();
  assert.equal(await fallback.locator("#hits").textContent(), "1 hit");
  assert.deepEqual(errors, []);
  console.log("Passed local-worker fallback and touch review.");
} finally {
  await browser.close();
}
