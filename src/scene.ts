import { predictions } from "./forecast.ts";
import { studyState } from "./fracture.ts";
import { skinStrain } from "./strain.ts";
import { lidEdges, rimSamples } from "./lids.ts";
import { shutter } from "./shutter.ts";
import { portraitLens } from "./lens.ts";
import { diffusion } from "./scatter.ts";
import { groom } from "./groom.ts";
import * as T from "three";
import { shoulders } from "./body.ts";
import { unpack } from "../physics/model.ts";
import expressionsURL from "./assets/expressions.bin.gz?url&inline";
import bodyURL from "./assets/shoulders.bin.gz?url&inline";
import locksURL from "./assets/locks.bin.gz?url&inline";
import { readGuides } from "./guides.ts";
import { arena } from "./arena.ts";
import { liquids } from "./fluids.ts";
import { contactField } from "./contact.ts";
import { advance, contactStain, damage, footprint, type History } from "./damage.ts";
import type { Track } from "./track.ts";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { characterSurface, guardExpression, neckFrame, performer, sclera } from "./rig.ts";
import { materials } from "./material.ts";
import { mitt } from "./glove.ts";
import { PlaybackQuality } from "./quality.ts";
import { guards } from "./guard.ts";
import type { Face, Volume } from "../physics/model.ts";
import { sectionBoundary } from "./boundary.ts";
import { anatomy, loadAnatomy } from "./anatomy.ts";
import { skullMatrix, start } from "../physics/motion.ts";
import { smooth, shots, type Snapshot } from "../physics/solver.ts";
import type { Eyes } from "./signs.ts";

export type Live = Snapshot & { eyes?: Eyes; pallor?: number };

export async function scene(canvas: HTMLCanvasElement, face: Face, vol: Volume, dirty: () => void) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(28, 1, 2, 2480);
  const stadium = arena(camera);
  const lens = portraitLens(renderer);
  world.add(stadium.mesh);
  let stabilized = false;

  const painted = new T.Matrix4(),
    paintedFrom = new T.Vector3();
  const orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = 83;
  orbit.maxDistance = 1300;
  orbit.zoomSpeed = 1.15;
  orbit.rotateSpeed = 0.73;
  orbit.screenSpacePanning = true;
  orbit.addEventListener("change", dirty);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  let preset = "home";
  orbit.addEventListener("start", () => {
    preset = "free";
  });
  const [lights, torsoData, guides, parts, expressions] = await Promise.all([
    materials(),
    unpack(bodyURL),
    unpack(locksURL).then(readGuides),
    loadAnatomy(),
    unpack(expressionsURL),
  ]);
  const { make: studio, shared } = lights;
  const material = studio("SKIN", 0xc2c1be);
  const interior = anatomy(parts, lights, face);
  let study = 1;
  let example = { pattern: 0, side: 1, amount: 0 };
  const cut = shared.cutaway.value;
  const { sculpt, surface } = characterSurface(face, vol, shoulders(torsoData));
  const act = performer(face, expressions);
  let captured = true;
  const head = new T.Group();
  const skin = new T.Mesh(sculpt.geo, material);
  const boundary = sectionBoundary(sculpt.geo, lights);
  head.add(skin, interior.root, boundary.mesh);
  const subsurface = diffusion(renderer, skin, lights);
  const hair = groom(sculpt.geo, surface, lights, guides);
  const injuries = damage(
    face,
    shared.marks.value,
    shared.woundShift.value,
    shared.injury.value,
    shared.wiping.value,
  );
  const imprint = sculpt.attr(new Float32Array(face.count * 4), 4).setUsage(T.DynamicDrawUsage);
  sculpt.geo.setAttribute("imprint", imprint);
  const load = new Float32Array(face.count);
  const contact = sculpt.attr(load, 1).setUsage(T.DynamicDrawUsage);
  sculpt.geo.setAttribute("contactLoad", contact);
  let mapping = false,
    hasContact = false;
  function drawContact(track: Track, ms: number) {
    const visible = mapping && ms > 0 && ms < track.release && !cut.x;
    if (!visible && !hasContact) return;
    hasContact = visible;
    if (visible) {
      contactField(load, vol, track.patch, ms, track.release);
      sculpt.refine(load, 1, contact.array as Float32Array);
    } else contact.array.fill(0);
    contact.needsUpdate = true;
  }
  let previousTrack: Track | undefined, previousHistory: History | undefined;
  const fluid = liquids(surface, vol, hair.locks, lights);
  const forecast = predictions({
    face,
    volume: vol,
    torso: torsoData,
    locks: hair.locks.locks,
    expressions,
  });
  head.add(hair.group, fluid.mesh);
  const margins = [-1, 1].map((side) => lidEdges(surface, side));
  const eyes = [-1, 1].map((side, i) => {
    const globe = sclera(side);
    const o = new T.Mesh(globe, studio("EYE", 0xc7c7c8));
    o.material.uniforms.eyeSide.value = side;
    o.material.uniforms.lidEdge = { value: margins[i].data };
    o.material.defines.RIM_SAMPLES = rimSamples;
    o.position.set(32.289 * side, 0, 0);
    head.add(o);
    return o;
  });
  const optic = new T.Matrix4(),
    angles = new T.Euler();
  const mouth = new T.Mesh(new T.SphereGeometry(1, 32, 24), studio("INTERIOR", 0x191719));
  mouth.position.set(0, -70, -12);
  mouth.scale.set(33, 20, 22);
  head.add(mouth);
  await Promise.all([
    document.fonts.load("italic 900 108px Barlow"),
    document.fonts.load("700 35px Inter"),
  ]);
  const pad = mitt(lights);
  const spare = mitt(lights);
  const exposure = shutter(head, pad.root, spare.root);
  const spareTransfer = { value: new T.Vector2() };
  spare.root.traverse((child) => {
    if (child instanceof T.Mesh && child.material.isShaderMaterial) {
      child.material.uniforms.transfer = spareTransfer;
      child.material.uniforms.expression = { value: new T.Vector4() };
    }
  });
  spare.root.visible = false;
  head.add(pad.root, spare.root);
  world.add(head);
  const shadow = new T.WebGLRenderTarget(1024, 1024, {
    depthTexture: new T.DepthTexture(1024, 1024),
  });
  const key = new T.OrthographicCamera(-210, 210, 210, -210, 10, 1170);
  const vp = new T.Matrix4(),
    focusPoint = new T.Vector3(0, -35, -35);
  const depth = new T.MeshDepthMaterial({ colorWrite: false });

  const sectionDepth = new T.ShaderMaterial({
    uniforms: { cutaway: shared.cutaway },
    colorWrite: false,
    vertexShader: `
      varying vec3 local;
      void main() {
        local = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 local;
      uniform vec2 cutaway;
      void main() {
        if (local.x * cutaway.y >= 0. && local.y + .15 * (local.z + 31.) >= -128.) discard;
        gl_FragColor = vec4(1.);
      }
    `,
  });
  sectionDepth.allowOverride = false;
  head.traverse((o) => {
    if (o instanceof T.Mesh && o.material.isShaderMaterial) {
      o.material.uniforms.keyVP.value = vp;
      o.material.uniforms.keyDepth.value = shadow.depthTexture;
    }
  });
  head.add(hair.locks.shadow);

  renderer.compile(pad.root, camera, world);
  renderer.compile(fluid.mesh, camera, world);
  const primed = new Set<number>();
  const follow = new T.Vector3();
  let strain: ReturnType<typeof skinStrain>;
  let active:
    | { frame: Live; track: Track; ms: number; base: History; handoff: number; until: number }
    | undefined;
  let showDamage = true,
    showWater = true,
    delayed = false;
  let look = 0,
    gloveMode = 0;
  function pose(frame: Live, track: Track, ms: number, base: History, handoff = 0, until = 320) {
    if (!active) {
      const reference = guardExpression(track.frames[0]);
      const neck = neckFrame(reference);
      sculpt.pose(reference, neck);
      interior.register(reference, sculpt.p, neck);
      strain = skinStrain(face, sculpt);
    }
    active = { frame, track, ms, base, handoff, until };
    drawContact(track, ms);
    if (previousTrack !== track || previousHistory !== base) {
      const pressure = footprint(face.count, vol, track, base);
      imprint.array.set(sculpt.attr(pressure, 4).array);
      imprint.needsUpdate = true;
      previousTrack = track;
      previousHistory = base;
    }

    function deform(raw: Snapshot, t: number, locked: boolean) {
      const f = act(raw, track, t, captured);
      injuries.pose(f, track, t, base, showDamage, delayed);
      const body = neckFrame(f, locked);
      sculpt.pose(
        f,
        body,
        showDamage ? injuries.apply : undefined,
        f.disp !== track.frames[0].disp || (track.overlap && t < 0),
      );
      return f;
    }
    if (look !== 2)
      fluid.prepare(
        track,
        base,
        showDamage,
        showWater,
        (t) => deform(track.at(t), t, false),
        forecast.take(track, base, showDamage, showWater, delayed, captured),
        delayed,
        captured,
      );
    const f = deform(frame, ms, stabilized);
    if (look !== 2 && (!cut.x || cut.y)) strain.update();
    const stain = showDamage ? contactStain(track, base, ms) : 0;
    shared.transfer.value.set(stain, f.side);
    spare.root.visible = handoff > 0 && gloveMode !== 2;
    if (handoff) {
      const { center, guard, other, wrist } = guards(f, track, ms, handoff === 2, until);
      f.center = center.toArray();
      f.wrist = wrist;
      spare.root.position.copy(guard);
      spare.root.quaternion.copy(other);
      spare.root.scale.x = -f.side;
      spareTransfer.value.set(showDamage ? base.transfer[Number(f.side < 0)] : 0, -f.side);
    }
    shared.padLocal.value.fromArray(f.center);
    const velocity = shared.padTravel.value;
    const early = track.at(ms - 2).center,
      late = track.at(ms + 2).center;
    velocity.set(late[0] - early[0], late[1] - early[1], late[2] - early[2]).multiplyScalar(0.25);
    velocity.clampLength(0, 1);
    shared.expression.value.set(f.brace, f.grimace, f.load, showDamage ? ms : -1000);

    const [cx, cy, cz] = track.patch.center;
    shared.ripple.value.set(cx, cy, cz, track.patch.value);
    shared.rippleTime.value = ms;

    shared.exertion.value = 1 - Math.exp(-base.count / 13);
    shared.pallor.value = showDamage ? (frame.pallor ?? 0) : 0;
    const skull = stabilized ? new T.Matrix4() : skullMatrix(f);
    skull.decompose(head.position, head.quaternion, head.scale);
    skin.visible = interior.retainSkin;
    boundary.update();
    example = studyState(cut.x === 3 ? study : 0, base, track, ms, cut.y);
    interior.illustrate(example.pattern, example.side, example.amount);
    interior.pose(
      f,
      track.strike.guard !== false,
      sculpt.p,
      neckFrame(f, stabilized),
      sculpt.elastic,
    );
    for (let i = 0; i < 2; i++) {
      const b = i === 0 ? f.blinkL : f.blinkR;
      const eye = eyes[i];
      const signs = showDamage ? frame.eyes : undefined;
      angles.set(
        f.gazeX - 0.112 + (signs?.gaze[2 * i] ?? 0),
        f.gazeY - 0.086 * f.side + (i === 0 ? 0.051 : -0.051) + (signs?.gaze[2 * i + 1] ?? 0),
        0,
        "YXZ",
      );
      eye.material.uniforms.eyeFrame.value
        .setFromMatrix4(optic.makeRotationFromEuler(angles))
        .transpose();
      eye.material.uniforms.closed.value = b;
      eye.material.uniforms.pupil.value = signs?.pupil[i] ?? 0;

      const exposed = cut.x > 0 && eye.position.x * cut.y >= 0;
      eye.visible = exposed
        ? (cut.x < 3 || (cut.x === 4 && interior.context)) && !interior.solo
        : b < 0.978;
      if (eye.visible) margins[i].update();
    }
    head.updateMatrix();
    mouth.visible = !cut.x || cut.y !== 0;
    pad.pose(f, surface.points);
    hair.update(f.blinkL, f.blinkR);
    if (hair.group.visible) hair.locks.pose(track, ms);
    fluid.draw(ms, f);
    dirty();
  }
  function refresh() {
    if (active)
      pose(active.frame, active.track, active.ms, active.base, active.handoff, active.until);
  }
  function section(level: number, half: number) {
    interior.show(level, half);
    skin.visible = interior.retainSkin;

    if (level && active && active.ms === start && !active.track.overlap)
      active.frame = active.track.at(start);
    fluid.mesh.visible = hair.group.visible = look !== 2 && (!cut.x || !!cut.y);
    refresh();
  }
  function appearance(id: number, hurt = showDamage, sweat = showWater, later = delayed) {
    delayed = later;
    shared.delayed.value = Number(hurt && later);
    look = id;
    showDamage = hurt;
    showWater = sweat;
    fluid.mesh.visible = look !== 2 && (!cut.x || !!cut.y);
    shared.clay.value = id === 2 ? 1 : 0;
    shared.lightMode.value = Number(id === 1);
    hair.group.visible = id !== 2 && (!cut.x || !!cut.y);
    canvas.parentElement!.dataset.look = String(look);
    refresh();
  }
  function lock(on: boolean) {
    stabilized = on;
    refresh();
  }
  function setGlove(mode: number) {
    gloveMode = mode;
    pad.mode(mode);
    spare.mode(mode);
    if (mode === 1 && !primed.has(mode)) renderer.compile(pad.root, camera, world);
    for (const m of [material, ...eyes.map((o) => o.material)])
      m.uniforms.gloveShadow.value = mode === 0 ? 1 : mode === 1 ? 0.18 : 0;
    refresh();
  }
  function render(rate = 0) {
    orbit.update();
    head.updateMatrixWorld();

    const desired = camera.position.clone();
    const local = orbit.target.clone();
    const dir = desired.clone().sub(orbit.target).normalize();
    const unit = new T.Vector3(1 / 86, 1 / 124, 1 / 126);
    local.add(new T.Vector3(0, 1, 76)).multiply(unit);
    const d = dir.clone().multiply(unit);
    const b = local.dot(d),
      disc = b * b - d.lengthSq() * (local.lengthSq() - 1);
    if (disc > 0) {
      const near = Math.min((-b + Math.sqrt(disc)) / d.lengthSq() + 35, orbit.maxDistance);
      if (near < orbit.maxDistance && near > orbit.getDistance())
        camera.position.copy(orbit.target).addScaledVector(dir, near);
    }
    camera.updateMatrixWorld();
    painted.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    paintedFrom.copy(camera.position);
    pad.root.getWorldPosition(follow).applyMatrix4(camera.matrixWorldInverse);
    shared.ball.value.copy(follow);
    if (spare.root.visible) {
      spare.root.getWorldPosition(follow).applyMatrix4(camera.matrixWorldInverse);
      shared.secondBall.value.set(follow.x, follow.y, follow.z, 1);
    } else shared.secondBall.value.w = 0;
    const close = orbit.getDistance() < home * 0.78;
    canvas.parentElement!.classList.toggle("detail", close);
    const rapid = quality.rapid && !close;
    hair.detail(rapid);
    hair.locks.detail(close || canvas.height > 1180);

    key.position
      .set(-0.72, 0.81, 0.69)
      .normalize()
      .applyQuaternion(camera.quaternion)
      .multiplyScalar(590)
      .add(focusPoint);
    key.up.copy(camera.up).applyQuaternion(camera.quaternion);
    key.lookAt(focusPoint);
    key.updateMatrixWorld();
    vp.multiplyMatrices(key.projectionMatrix, key.matrixWorldInverse);
    const visible = pad.root.visible,
      resting = spare.root.visible;
    spare.root.visible = resting && gloveMode === 0;
    pad.root.visible = material.uniforms.gloveShadow.value === 1;
    stadium.mesh.visible = false;
    hair.locks.shadow.visible = hair.group.visible;
    hair.group.visible = fluid.mesh.visible = false;
    renderer.setRenderTarget(shadow);
    if (cut.x) {
      interior.shadow(true);
      skin.material = sectionDepth;
      boundary.mesh.visible = false;
      mouth.visible = false;
    }
    world.overrideMaterial = depth;
    renderer.render(world, key);
    const focus =
      lens.enabled && look === 0 && !cut.x && gloveMode !== 1 && orbit.getDistance() > 410;
    if (focus) {
      const moving = rate >= 0.12 && active !== undefined;
      if (active)
        world.overrideMaterial = exposure.update(camera, active, moving ? rate : 0, stabilized);
      lens.measure(world, camera, head, orbit.target, moving);
    }
    world.overrideMaterial = null;
    if (cut.x) interior.shadow(false);
    skin.material = material;
    boundary.mesh.visible = !!cut.x && skin.visible;
    mouth.visible = !cut.x || cut.y !== 0;
    renderer.setRenderTarget(null);
    hair.locks.shadow.visible = false;
    subsurface.render(
      camera,
      camera.position.distanceTo(orbit.target),
      look !== 2 && (!cut.x || !!cut.y),
      rapid,
    );
    pad.root.visible = visible;
    spare.root.visible = resting;
    hair.group.visible = look !== 2 && (!cut.x || !!cut.y);
    fluid.mesh.visible = hair.group.visible;
    stadium.mesh.visible = look === 0;
    if (stadium.mesh.visible) stadium.draw(renderer);

    const first = pad.root.visible && !primed.has(gloveMode);
    if (first) for (const mesh of pad.root.children) mesh.frustumCulled = false;
    renderer.render(world, camera);
    if (first) {
      for (const mesh of pad.root.children) mesh.frustumCulled = true;
      primed.add(gloveMode);
    }
    if (focus) lens.resolve(camera);
    camera.position.copy(desired);
  }
  let home = 640,
    activeSide = 1;
  const quality = new PlaybackQuality((w, h, ratio) => {
    renderer.setDrawingBufferSize(w, h, ratio);
    hair.height.value = canvas.height;
    dirty();
  });
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    quality.resize(w, h, devicePixelRatio || 1);
    const aspect = w / h,
      old = home;

    const portrait = w <= 880 && h > 525;
    const baseDistance = 549 + 94 * smooth(1.43, 0.93, aspect) + 52 * smooth(760, 480, h);
    home =
      1.169 *
      Math.min(980, Math.max(baseDistance, portrait ? Math.max(768, 411 / aspect) : 525 / aspect));
    camera.aspect = aspect;
    camera.position
      .sub(orbit.target)
      .multiplyScalar(home / old)
      .add(orbit.target);
    camera.setViewOffset(w, h, 0, Math.floor((h < 680 ? 0.04 : 0.055) * h), w, h);
    camera.updateProjectionMatrix();
    if (["home", "bust", "hair", "reaction", "deformation"].includes(preset))
      view(preset, activeSide);
    else if (preset.startsWith("study-")) view(preset.slice(6), activeSide);
    dirty();
  }
  function view(id = "home", side = 1, shot = 0) {
    preset = id;
    canvas.parentElement!.classList.toggle("reacting", id === "reaction");
    activeSide = side;
    const dir = new T.Vector3(-0.214 * side, 0.094, 0.977);
    const narrow = smooth(1.5, 0.94, camera.aspect);
    const inset = canvas.clientWidth > 680 ? 40 * narrow : 0;
    const shortPhone = canvas.clientWidth <= 550 ? smooth(750, 545, canvas.clientHeight) : 0;
    const target = new T.Vector3(side * (13 - 49 * narrow), -22 - 19 * shortPhone, -35);
    let distance = home;
    if (id === "home") distance *= 1.09 + 0.044 * narrow + 0.17 * shortPhone;
    if (id === "bust") {
      dir.set(-0.56 * side, 0.04, 0.83);
      target.set((20 - 32 * narrow) * side - inset, -64, -62);
      distance = Math.min(1260, home * 1.36);
    }
    if (id === "front") {
      dir.set(0, 0.121, 1);
      target.x = 0;
    }
    if (id === "reaction" || id === "deformation") {
      dir.set(0, 0.042, 1);
      target.set(-inset * 0.72, -33, -4);
      distance = Math.max(510 + 48 * smooth(810, 570, canvas.clientHeight), 406 / camera.aspect);
    }
    if (id === "left" || id === "right") {
      dir.set(id === "left" ? -1 : 1, 0, 0);
      target.x = 0;
      target.z = -62;
      distance = home * 1.12;
    }
    if (id === "below") {
      dir.set(0, -0.94, 0.62);
      target.set(0, -52, -24);
    }
    if (id === "hair") {
      dir.set(-0.29 * side, 0.185, 0.95);
      target.set(-4 * side, 65, -21);
      distance = Math.min(820, Math.max(274, 325 / camera.aspect));
    }
    if (id === "detail") {
      const [x, y, z] = shots[shot].point;
      dir.set((shot === 1 || shot === 3 ? -0.12 : -0.65) * side, -0.04, 0.83);
      target.set(x * side, y, z);
      distance = home * 0.39;
    }
    if (id === "fracture") {
      const [x, y, z, theta, pitch, d] = [
        [0, -17, -35, 0, 7, 570],
        [0, -17, -35, 0, 7, 570],
        [0, -10, 18, 24, 4, 188],
        [58, -23, -37, 74, 12, 249],
        [7, -83, 8, 22, -8, 268],
        [30, 46, -12, 25, 34, 327],
      ][shot];
      const yaw = (theta * Math.PI) / 180,
        tilt = (pitch * Math.PI) / 180;
      dir.set(
        side * Math.sin(yaw) * Math.cos(tilt),
        Math.sin(tilt),
        Math.cos(yaw) * Math.cos(tilt),
      );
      target.set(side * x, y, z);
      distance = d * Math.max(1, 0.65 / camera.aspect);
    }
    camera.fov = 28;

    if (id === "home" && canvas.clientWidth <= 880 && canvas.clientHeight > 525)
      camera.fov = Math.max(
        28,
        (Math.atan(150 / (camera.aspect * Math.min(1300, distance))) * 360) / Math.PI,
      );
    if (cut.x && !cut.y && ["home", "front", "left", "right"].includes(id)) {
      preset = "study-" + id;
      const yaw =
        ((id === "home" ? -38 * side : id === "left" ? -90 : id === "right" ? 90 : 0) * Math.PI) /
        180;
      dir.set(Math.sin(yaw), 0, Math.cos(yaw));
      const short = smooth(760, 560, canvas.clientHeight);
      target.set(0, -26 - 5 * short, -65);
      distance = Math.min(1260, 1.48 * home);
      const halfHeight = home * (1.203 + 0.02 * short) * Math.tan((14 * Math.PI) / 180);
      camera.fov = (360 / Math.PI) * Math.atan(halfHeight / distance);
    }
    camera.updateProjectionMatrix();
    orbit.target.copy(target);
    camera.position.copy(dir.normalize().multiplyScalar(distance)).add(target);
    camera.up.set(0, 1, 0);
    orbit.update();
    dirty();
  }

  const skinVertex = new Map<string, number>();
  function nearest(x: number, y: number) {
    const key = x + "/" + y;
    let found = skinVertex.get(key);
    if (found === undefined) {
      let best = Infinity;
      found = 0;
      for (let i = 0; i < face.count; i++) {
        const k = 7 * i;
        if (face.skin[k + 2] < -25) continue;
        const d = (face.skin[k] - x) ** 2 + (face.skin[k + 1] - y) ** 2;
        if (d < best) {
          best = d;
          found = i;
        }
      }
      skinVertex.set(key, found);
    }
    return found;
  }
  const spot = new T.Vector3(),
    outward = new T.Vector3();
  function locate(points: [number, number][]) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    return points.map(([x, y]) => {
      const k = 3 * nearest(x, y);
      spot.set(sculpt.p[k], sculpt.p[k + 1], sculpt.p[k + 2]);
      outward
        .copy(spot)
        .sub(new T.Vector3(0, -20, -62))
        .transformDirection(head.matrixWorld);
      spot.applyMatrix4(head.matrixWorld);
      const facing = outward.dot(paintedFrom.clone().sub(spot).normalize());
      spot.applyMatrix4(painted);
      return {
        x: (0.5 + 0.5 * spot.x) * w,
        y: (0.5 - 0.5 * spot.y) * h,
        shown: facing > 0.12 && Math.abs(spot.z) < 1,
      };
    });
  }
  function zoom(step: number) {
    preset = "free";
    camera.position.sub(orbit.target).multiplyScalar(step).add(orbit.target);
    orbit.update();
    dirty();
  }
  function hitTest(e: MouseEvent, choose = false) {
    const ray = new T.Raycaster();
    const { left, top, width, height } = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(((e.clientX - left) / width) * 2 - 1, 1 - ((e.clientY - top) / height) * 2),
      camera,
    );
    return interior.probe(ray, skin, choose);
  }
  function pick(e: MouseEvent) {
    const restoring = interior.solo;
    hitTest(e, true);
    if (restoring && !interior.solo) refresh();
    dirty();
  }
  function focus(e: MouseEvent) {
    const hit = hitTest(e);
    if (!hit) return;
    const offset = camera.position
      .clone()
      .sub(hit.point)
      .normalize()
      .multiplyScalar(Math.min(orbit.getDistance() * 0.77, home * 0.51));
    preset = "free";
    orbit.target.copy(hit.point);
    camera.position.copy(offset.add(hit.point));
    orbit.update();
    dirty();
  }
  canvas.addEventListener("dblclick", focus);
  window.addEventListener("resize", resize);
  resize();
  function retarget(shot: number, side: number) {
    if (preset === "detail" || preset === "hair" || preset === "home" || preset === "bust")
      view(preset, side, shot);
  }
  function nextHit(track: Track, base: History, ms: number) {
    const water = look !== 2 && showWater ? fluid.carry(ms) : base.moisture;
    const result = advance(base, track, water, ms);
    result.runoff = look !== 2 && showWater ? fluid.runoff(ms) : base.runoff;
    if (look !== 2 && ms >= 120 && ms < 320) result.airborne = fluid.airborne(ms);
    return result;
  }
  return {
    camera,
    orbit,
    quality,
    section,
    get example() {
      return example;
    },
    study: (mode: number) => {
      study = mode;
      refresh();
    },
    get inspecting() {
      return cut.x > 0;
    },
    settle: (dt: number) => (look !== 2 && showWater ? fluid.settle(dt) : undefined),
    pick,
    available: interior.available,
    choosePart: (i: number) => {
      interior.choosePart(i);
      refresh();
    },
    vessels: (mode: number, context: boolean) => {
      interior.vessels(mode, context);
      refresh();
    },
    get isolated() {
      return interior.solo;
    },
    measure: interior.measure,
    locator: () => interior.project(camera),
    unselect: () => {
      interior.reset();
      refresh();
    },
    isolate: (value: boolean) => {
      interior.isolate(value);
      refresh();
    },
    rig: hair.locks.rig,
    warm: forecast.wake,
    expressions: (enabled: boolean) => {
      captured = enabled;
      refresh();
    },
    get wetState() {
      return [look, showDamage, showWater, delayed, captured].join("/");
    },
    anticipate(track: Track, base: History) {
      if (look !== 2 && (showDamage || showWater))
        forecast.anticipate({
          track,
          base,
          blood: showDamage,
          water: showWater,
          later: delayed,
          captured,
        });
    },
    nextHit,
    pose,
    setGlove,
    contactMap(on: boolean) {
      mapping = on;
      if (active) drawContact(active.track, active.ms);
      dirty();
    },
    motionMap: (on: boolean) => {
      shared.showMotion.value = Number(on);
      dirty();
    },
    project(p: T.Vector3) {
      p.applyMatrix4(painted);
      p.x = (0.5 + 0.5 * p.x) * canvas.clientWidth;
      p.y = (0.5 - 0.5 * p.y) * canvas.clientHeight;
      return p;
    },
    lens: (on: boolean) => {
      lens.enabled = on;
      dirty();
    },
    view,
    zoom,
    locate,
    injuries: injuries.state,
    render,
    lock,
    retarget,
    appearance,
  };
}
