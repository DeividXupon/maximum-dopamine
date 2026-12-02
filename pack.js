const stage = document.querySelector(".stage");
const pack = document.querySelector(".pack");
const display = pack.closest(".display");
const title = pack.querySelector("h1");
const titleText = title.querySelector("span");
const foil = document.querySelector(".pack__foil");
const context = foil.getContext("2d");
const shine = document.querySelector(".pack__shine");
const lightContext = shine.getContext("2d");

const width = 350;
const height = 490;
const sealHeight = 36;
const teeth = 35;
const pitch = width / teeth;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const silhouette = createWrapperPath();
const mask = document.createElement("canvas");
mask.width = width * 2;
mask.height = height * 2;
const maskContext = mask.getContext("2d");
maskContext.scale(2, 2);
maskContext.fill(silhouette);
pack.style.setProperty("--foil-silhouette", `url("${mask.toDataURL()}")`);

const grain = createGrain();
// Sample the relief at a fixed resolution, independent of the display density.
shine.width = 180;
shine.height = Math.round(shine.width * height / width);
const lightPixels = lightContext.createImageData(shine.width, shine.height);
const lightChannels = lightPixels.data;
for (let pixel = 0; pixel < lightChannels.length; pixel += 4) {
  lightChannels[pixel] = 189;
  lightChannels[pixel + 1] = 211;
  lightChannels[pixel + 2] = 255;
}
const normals = createSurfaceNormals();
const radiansPerDegree = Math.PI / 180;
const tilt = { x: 0, y: 0, targetX: 0, targetY: 0, frame: 0, time: 0 };
const drawShadow = createPackShadow(document.querySelector(".pack-shadow"), silhouette, { width, height });
const effectsInterval = 1000 / 32;
let effectsFrame = 0;
let lastEffectsPaint = 0;
let lastLightPitch;
let lastLightYaw;
let foilPainted = false;

function drawPackEffects() {
  const packWidth = pack.clientWidth;
  if (!packWidth) return;

  const float = new DOMMatrixReadOnly(getComputedStyle(pack).transform);
  const x = reducedMotion.matches ? 0 : tilt.x;
  const y = reducedMotion.matches ? 0 : tilt.y;
  const pose = float.rotate(x, 0, 0).rotate(0, y, 0);
  const pitch = Math.atan2(-pose.m32, Math.hypot(pose.m31, pose.m33)) / radiansPerDegree;
  const yaw = Math.atan2(pose.m31, pose.m33) / radiansPerDegree;
  const idleX = Math.atan2(-float.m32, Math.hypot(float.m31, float.m33)) / radiansPerDegree;
  const idleY = Math.atan2(float.m31, float.m33) / radiansPerDegree;

  drawReflections(pitch, yaw);
  drawShadow?.(float, pose, width / packWidth);
  pack.dispatchEvent(new CustomEvent("pack-tilt", { detail: { x, y, idleX, idleY } }));
}

function animatePackEffects(time) {
  if (pack.dataset.cutState === "open") return;
  if (time - lastEffectsPaint >= effectsInterval) {
    drawPackEffects();
    lastEffectsPaint = time;
  }
  effectsFrame = requestAnimationFrame(animatePackEffects);
}

function syncPackEffects() {
  cancelAnimationFrame(effectsFrame);
  drawPackEffects();
  if (!reducedMotion.matches) effectsFrame = requestAnimationFrame(animatePackEffects);
}

function surfacePhase(angle) {
  return { sin: Math.sin(angle), cos: Math.cos(angle) };
}

function sineSum(a, b) {
  return a.sin * b.cos + a.cos * b.sin;
}

function surfaceColumn(x) {
  return {
    shoulder: x ** 6,
    fullness: 0.17 * (1 - x * x),
    wave: surfacePhase(4 * x),
    fineFold: surfacePhase(6 * x),
    pleat: surfacePhase(Math.PI * teeth * (x + 1)),
  };
}

function surfaceRow(y) {
  const seam = 1 / (1 + ((Math.abs(y) - 0.86) / 0.13) ** 4);
  const curvature = 1 - y * y;
  return {
    curvature,
    fullness: 0.085 * curvature,
    wave: surfacePhase(3 * y),
    fold: surfacePhase(8 * y),
    fineFold: surfacePhase(17 * y),
    pleatAmplitude: 0.0015 * seam,
  };
}

function surfaceHeight(column, row) {
  const fullness = column.fullness + row.fullness;
  const waviness = 0.008 * sineSum(column.wave, row.wave) * row.curvature;
  const fineFold = row.fineFold.sin * column.fineFold.cos - row.fineFold.cos * column.fineFold.sin;
  const edgeFold = column.shoulder * (0.008 * sineSum(row.fold, column.wave) + 0.003 * fineFold);
  const pleats = row.pleatAmplitude * sineSum(column.pleat, row.wave);
  return fullness + waviness + edgeFold + pleats;
}

function createSurfaceNormals() {
  const field = new Float32Array(shine.width * shine.height * 2);
  const step = 0.004;
  const columns = Array.from({ length: shine.width }, (_, index) => {
    const x = (2 * (index + 0.5)) / shine.width - 1;
    return [surfaceColumn(x - step), surfaceColumn(x), surfaceColumn(x + step)];
  });
  for (let row = 0; row < shine.height; row++) {
    const y = (2 * (row + 0.5)) / shine.height - 1;
    const top = surfaceRow(y - step);
    const middle = surfaceRow(y);
    const bottom = surfaceRow(y + step);
    for (let column = 0; column < shine.width; column++) {
      const [left, center, right] = columns[column];
      const dx = (surfaceHeight(left, middle) - surfaceHeight(right, middle)) / (2 * step);
      const dy = (surfaceHeight(center, top) - surfaceHeight(center, bottom)) / (2 * step * height / width);
      const length = Math.hypot(dx, dy, 1);
      const index = 2 * (row * shine.width + column);
      field[index] = dx / length;
      field[index + 1] = dy / length;
    }
  }
  return field;
}

function drawReflections(pitchDegrees, yawDegrees) {
  if (pitchDegrees === lastLightPitch && yawDegrees === lastLightYaw) return;
  const yaw = yawDegrees * radiansPerDegree;
  const pitch = pitchDegrees * radiansPerDegree;
  for (let i = 0, alpha = 3; i < normals.length; i += 2, alpha += 4) {
    const x = normals[i] + yaw;
    const y = normals[i + 1] - pitch;

    // Two elongated studio lights, sampled in surface-normal space.
    const keyX = (x + 0.21 + y * 0.21) / 0.061;
    const keyY = (y + 0.026) / 0.144;
    const keySquared = keyX * keyX;
    const key = 0.27 / ((1 + keySquared * keySquared) * (1 + keyY * keyY));
    const rimX = (x - 0.289 - y * 0.12) / 0.03;
    const rimY = (y - 0.041) / 0.101;
    const rimSquared = rimX * rimX;
    const rim = 0.15 / ((1 + rimSquared * rimSquared) * (1 + rimY * rimY));

    lightChannels[alpha] = 255 * (key + rim);
  }
  lightContext.putImageData(lightPixels, 0, 0);
  lastLightPitch = pitchDegrees;
  lastLightYaw = yawDegrees;
}

function setTiltTarget(x, y) {
  tilt.targetX = x;
  tilt.targetY = y;
  if (tilt.frame) return;
  tilt.time = performance.now();
  tilt.frame = requestAnimationFrame(updateTilt);
}

function updateTilt(time) {
  const distance = Math.hypot(tilt.targetX - tilt.x, tilt.targetY - tilt.y);
  const resting = reducedMotion.matches || distance < 0.05;
  const ease = resting ? 1 : 1 - Math.exp(-Math.max(0, time - tilt.time) / 108);
  tilt.x += (tilt.targetX - tilt.x) * ease;
  tilt.y += (tilt.targetY - tilt.y) * ease;
  tilt.time = time;
  pack.style.setProperty("--tilt-x", `${tilt.x}deg`);
  pack.style.setProperty("--tilt-y", `${tilt.y}deg`);
  tilt.frame = resting ? 0 : requestAnimationFrame(updateTilt);
}

function gradient(x1, y1, x2, y2, stops) {
  const fill = context.createLinearGradient(x1, y1, x2, y2);
  for (const [position, color] of stops) {
    fill.addColorStop(position, color);
  }
  return fill;
}

function createWrapperPath() {
  const path = new Path2D();
  path.moveTo(0, 7);
  for (let tooth = 0; tooth < teeth; tooth++) {
    path.lineTo((tooth + 0.5) * pitch, 0);
    path.lineTo((tooth + 1) * pitch, 7);
  }
  path.lineTo(width, sealHeight);
  path.bezierCurveTo(337, 47, 342, 69, 341, 103);
  path.bezierCurveTo(342, 231, 338, 376, 341, 435);
  path.quadraticCurveTo(341, 448, width, height - sealHeight);
  path.lineTo(width, height - 7);
  for (let tooth = teeth; tooth > 0; tooth--) {
    path.lineTo((tooth - 0.5) * pitch, height);
    path.lineTo((tooth - 1) * pitch, height - 7);
  }
  path.lineTo(0, height - sealHeight);
  path.quadraticCurveTo(9, 448, 8, 435);
  path.bezierCurveTo(9, 325, 3, 187, 8, 78);
  path.quadraticCurveTo(9, 47, 0, sealHeight);
  path.closePath();
  return path;
}

function createGrain() {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 128;
  const tileContext = tile.getContext("2d");
  const pixels = tileContext.createImageData(tile.width, tile.height);
  let seed = 547;

  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const tone = seed >>> 31 ? 245 : 8;
    pixels.data[i] = tone;
    pixels.data[i + 1] = tone;
    pixels.data[i + 2] = tone;
    pixels.data[i + 3] = (seed >>> 27) & 7;
  }

  tileContext.putImageData(pixels, 0, 0);
  return context.createPattern(tile, "repeat");
}

function drawSeal(top) {
  const y = top ? 0 : height - sealHeight;
  context.fillStyle = gradient(0, y, 0, y + sealHeight, [
    [0, top ? "#2448c9" : "#0c247c"],
    [0.19, top ? "#3a5beb" : "#364cd3"],
    [0.64, "#203cb9"],
    [1, "#071858"],
  ]);
  context.fillRect(0, y, width, sealHeight);

  for (let tooth = 0; tooth < teeth; tooth++) {
    const x = tooth * pitch;
    context.fillStyle = gradient(x, 0, x + pitch, 0, [
      [0, "#010b4866"],
      [0.3, "#07165600"],
      [0.5, "#a9bafe3b"],
      [0.64, "#d9e6ff74"],
      [0.78, "#536edf2b"],
      [1, "#020d5170"],
    ]);
    context.fillRect(x, y, pitch, sealHeight);
  }

  context.fillStyle = gradient(0, 0, width, 0, [
    [0, "#060d412e"],
    [0.16, "#96b8ff40"],
    [0.32, "#96b8ff00"],
    [0.67, "#01072c42"],
    [0.88, "#a99eff27"],
    [1, "#030b4638"],
  ]);
  context.fillRect(0, y, width, sealHeight);
}

function drawFolds() {
  for (const direction of [1, -1]) {
    const edge = direction === 1 ? sealHeight : height - sealHeight;
    const hem = edge - direction * 2;
    context.fillStyle = gradient(0, hem, 0, edge + direction * 9, [
      [0, "#040e4b00"],
      [0.2, "#040e4b5c"],
      [0.36, "#c3d6ff39"],
      [1, "#c3d6ff00"],
    ]);
    context.fillRect(0, Math.min(hem, edge + direction * 9), width, 11);

    for (let tooth = 0; tooth < teeth; tooth++) {
      const x = (tooth + 0.57) * pitch;
      const length = 14 + 37 * Math.abs(Math.sin(tooth * 1.73 + direction));
      const tip = edge + direction * length;
      const bend = (tooth / teeth - 0.5) * -10;
      const mid = edge + direction * length * 0.44;
      context.fillStyle = gradient(0, edge, 0, tip, [
        [0, "#b8c8ff42"],
        [0.18, "#b8c8ff23"],
        [1, "#b8c8ff00"],
      ]);
      context.beginPath();
      context.moveTo(x - 1.9, edge);
      context.quadraticCurveTo(x + bend * 0.15, mid, x + bend, tip);
      context.quadraticCurveTo(x + bend * 0.48 + 1.2, mid, x + 1.3, edge);
      context.fill();

      context.strokeStyle = gradient(0, edge, 0, tip, [
        [0, "#05145575"],
        [1, "#05145500"],
      ]);
      context.beginPath();
      context.moveTo(x + 1.7, edge);
      context.quadraticCurveTo(x + bend * 0.48 + 1.6, mid, x + bend + 0.4, tip);
      context.stroke();
    }
  }
}

function drawFoil() {
  const scale = Math.min(2, window.devicePixelRatio || 1) * pack.clientWidth / width;
  if (!scale) return;
  const pixelWidth = Math.ceil(width * scale);
  const pixelHeight = Math.ceil(height * scale);
  if (foilPainted && foil.width === pixelWidth && foil.height === pixelHeight) return;
  foil.width = pixelWidth;
  foil.height = pixelHeight;
  context.scale(foil.width / width, foil.height / height);

  context.clip(silhouette);
  context.fillStyle = gradient(0, 0, width, 0, [
    [0, "#08194f"],
    [0.029, "#2e4cb9"],
    [0.053, "#6683f4"],
    [0.10, "#3b57e3"],
    [0.22, "#294ce1"],
    [0.45, "#2744d2"],
    [0.74, "#182ca7"],
    [0.92, "#142588"],
    [0.97, "#4456c0"],
    [1, "#101951"],
  ]);
  context.fillRect(0, 0, width, height);

  context.fillStyle = gradient(65, 25, 309, 448, [
    [0, "#1c1a726e"],
    [0.21, "#7994fb21"],
    [0.41, "#92b9ff00"],
    [0.55, "#86a0ff27"],
    [0.69, "#385bc51a"],
    [1, "#030c4c50"],
  ]);
  context.fillRect(0, 0, width, height);

  drawSeal(true);
  drawSeal(false);
  drawFolds();

  context.strokeStyle = gradient(0, 0, width, height, [
    [0, "#d7dcff7a"],
    [0.28, "#9fadff30"],
    [0.56, "#090e614d"],
    [0.86, "#9fadff2b"],
    [1, "#03092b75"],
  ]);
  context.lineWidth = 2;
  context.stroke(silhouette);

  context.fillStyle = grain;
  context.fillRect(0, 0, width, height);
  foilPainted = true;
}

function fitTitle() {
  const titleStyle = getComputedStyle(title);
  const available = parseFloat(titleStyle.width);
  const used = parseFloat(getComputedStyle(titleText).width);
  const spacing = parseFloat(titleStyle.letterSpacing);
  const characters = titleText.textContent.length;
  title.style.setProperty("--title-spacing", `${spacing + (available - used) / characters}px`);
}

drawFoil();
const redrawTear = createPackTear(pack, foil, shine, { width, height });
foil.addEventListener("contextrestored", () => {
  foilPainted = false;
  drawFoil();
  redrawTear?.();
});
shine.addEventListener("contextrestored", () => {
  lastLightPitch = undefined;
  drawPackEffects();
});
new ResizeObserver(() => {
  drawFoil();
  fitTitle();
  redrawTear?.();
}).observe(pack);
document.fonts.ready.then(fitTitle);

const cutPitch = -11;
let stagePointer = null;
let emblemPulse;
let emblemPress;

function playEmblemPulse() {
  if (reducedMotion.matches) return;

  const startScale = getComputedStyle(pack).getPropertyValue("--emblem-scale") || "1";
  emblemPulse?.cancel();
  emblemPulse = pack.animate([
    { "--emblem-scale": startScale, easing: "ease-out" },
    { offset: 0.35, "--emblem-scale": "0.982", easing: "ease-out" },
    { "--emblem-scale": "1" },
  ], 180);
}

pack.addEventListener("pointerenter", (event) => {
  if (event.pointerType === "mouse" && emblemPulse?.playState !== "running") playEmblemPulse();
});

pack.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  emblemPress = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

function isNearEmblemPress(event) {
  return event.pointerId === emblemPress?.id
    && Math.hypot(event.clientX - emblemPress.x, event.clientY - emblemPress.y) <= 6;
}

function clearEmblemPress(event) {
  if (event.pointerId === emblemPress?.id) emblemPress = null;
}

pack.addEventListener("pointermove", (event) => {
  if (!isNearEmblemPress(event)) clearEmblemPress(event);
});
pack.addEventListener("pointerup", (event) => {
  if (isNearEmblemPress(event) && event.button === 0) playEmblemPulse();
  clearEmblemPress(event);
});
pack.addEventListener("pointercancel", clearEmblemPress);
pack.addEventListener("pointerleave", clearEmblemPress);

function followPointer() {
  if (display.inert || reducedMotion.matches || pack.dataset.cutState === "open" || pack.hasAttribute("data-tearing")) return;
  if (!stagePointer) {
    setTiltTarget(0, 0);
    return;
  }
  const bounds = stage.getBoundingClientRect();
  const { x: clientX, y: clientY } = stagePointer;
  if (clientX < bounds.left || clientX >= bounds.right || clientY < bounds.top || clientY >= bounds.bottom) {
    setTiltTarget(0, 0);
    return;
  }
  const x = (clientX - bounds.left - bounds.width / 2) / pack.clientWidth;
  const y = (clientY - bounds.top - bounds.height / 2) / pack.clientHeight;
  setTiltTarget(-12 * Math.tanh(1.6 * y), 18 * Math.tanh(1.6 * x));
}

stage.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse") return;
  stagePointer = { x: event.clientX, y: event.clientY };
  followPointer();
});

pack.addEventListener("pack-tear-start", () => {
  if (!reducedMotion.matches) setTiltTarget(cutPitch, 0);
});
pack.addEventListener("pack-tear-end", followPointer);
stage.addEventListener("pointerleave", () => {
  stagePointer = null;
  followPointer();
});
reducedMotion.addEventListener("change", () => {
  if (reducedMotion.matches) emblemPulse?.cancel();
  setTiltTarget(pack.hasAttribute("data-tearing") && !reducedMotion.matches ? cutPitch : 0, 0);
  if (!display.hasAttribute("data-pack-loading")) syncPackEffects();
});

async function showPackWhenReady() {
  const preview = new Image();
  preview.src = "assets/logo-bb-3d-preview.png?v=light-blue-emblem";
  await Promise.allSettled([
    pack.querySelector(".pack__brand").decode(),
    preview.decode(),
    document.fonts.load('350 20px "Inter"', titleText.textContent),
    document.fonts.load('730 16px "Doto"', pack.querySelector(".pack__print p").textContent),
    import("./pack-model.js?v=firm-emblem").then(({ emblemReady }) => emblemReady),
  ]);

  drawFoil();
  fitTitle();
  syncPackEffects();
  await new Promise(requestAnimationFrame);
  display.removeAttribute("data-pack-loading");

  if (!reducedMotion.matches) {
    const entrance = display.animate([
      {
        opacity: 0,
        transform: "perspective(900px) translate3d(0, 46px, -70px) rotateX(15deg) rotateZ(-5deg) scale(.90)",
        easing: "cubic-bezier(.22,.69,.28,1)",
      },
      {
        offset: 0.58, opacity: 1,
        transform: "perspective(900px) translate3d(0, -7px, 0) rotateX(-3deg) rotateZ(1.4deg) scale(1.025)",
        easing: "cubic-bezier(.28,.48,.4,1)",
      },
      {
        offset: 0.82, opacity: 1,
        transform: "perspective(900px) translate3d(0, 2px, 0) rotateX(0.8deg) rotateZ(-.35deg) scale(.997)",
        easing: "ease-out",
      },
      { opacity: 1, transform: "perspective(900px) translate3d(0, 0, 0) rotateX(0deg) rotateZ(0deg) scale(1)" },
    ], { duration: 760 });
    const finishOnReduce = () => { if (reducedMotion.matches) entrance.finish(); };
    reducedMotion.addEventListener("change", finishOnReduce);
    await entrance.finished.catch(() => {});
    reducedMotion.removeEventListener("change", finishOnReduce);
  }

  display.inert = false;
  setScratchGuidance("open");
  followPointer();
}

void showPackWhenReady();
