function createScratchSurface(area, isEnabled, reducedMotion, {
  getArtwork, onScratchChange, onStrokeStart, onRevealStart, onRevealComplete,
}) {
  const marks = area.querySelector(".scratch-card__marks");
  const debris = area.querySelector(".scratch-card__debris");
  const corners = [...area.querySelectorAll(".scratch-card__corner")];
  const brush = marks.getContext("2d");
  const dust = debris.getContext("2d");
  const saved = document.createElement("canvas");
  saved.width = marks.width;
  saved.height = marks.height;
  const savedMarks = saved.getContext("2d");
  const sample = document.createElement("canvas");
  sample.width = 96;
  sample.height = Math.round(sample.width * marks.height / marks.width);
  const sampler = sample.getContext("2d", { willReadFrequently: true });
  const revealColor = "#e3f0ff";
  const revealThreshold = 0.75;
  const revealDuration = 520;
  const brushScale = marks.width / 576;
  const nibScale = brushScale * 2.5025;
  const margin = 48 * nibScale;
  const flakes = [];
  const colors = ["#9bbdff", "#c7e2ff", "#e3f0ff", "#6693ec"];
  const nib = { x: 0.29, y: 0.957 };
  const bristles = [
    [-18.2, 2.1], [-14.9, 3.2], [-10.9, 3.9], [-3.3, 9.8], [4.6, 4.8],
    [9.2, 3.2], [12.9, 2.8], [16.1, 2.4], [18.9, 1.4],
  ];
  const random = (low, high) => low + (high - low) * Math.random();
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const delta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });

  let pointer = null;
  let previous;
  let strokeDirection;
  let strokeLength = 0;
  let strands = [];
  let frame = 0;
  let frameTime = 0;
  let marksChanged = false;
  let coverageChanged = false;
  let coverageTime = -Infinity;
  let facePixels;
  let reveal = null;
  let resultPattern = brush?.createPattern(getArtwork(), "no-repeat");

  function refreshArtwork(height) {
    const artwork = getArtwork();
    height ??= artwork.height;
    resultPattern = brush?.createPattern(artwork, "no-repeat");
    for (const context of [brush, savedMarks]) {
      if (!context) continue;
      context.save();
      if (height < artwork.height) {
        context.beginPath();
        context.rect(0, 0, artwork.width, height);
        context.clip();
      }
      context.globalCompositeOperation = "source-in";
      context.drawImage(artwork, 0, 0);
      context.restore();
    }
  }

  function mapPointer() {
    // Invert the plane's projection so strokes stay under the pointer through 3D tilt.
    const [origin, top, left, far] = corners.map(corner => {
      const bounds = corner.getBoundingClientRect();
      return { x: bounds.left, y: bounds.top };
    });
    const rightEdge = delta(top, far);
    const bottomEdge = delta(left, far);
    const error = {
      x: origin.x + far.x - top.x - left.x,
      y: origin.y + far.y - top.y - left.y,
    };
    const divisor = cross(rightEdge, bottomEdge);
    const horizontal = cross(error, bottomEdge) / divisor;
    const vertical = cross(rightEdge, error) / divisor;
    const xAxis = delta(top, origin);
    const yAxis = delta(left, origin);

    return (event) => {
      const x = event.clientX - origin.x;
      const y = event.clientY - origin.y;
      const u = { x: xAxis.x * (1 + horizontal) - x * horizontal, y: xAxis.y * (1 + horizontal) - y * horizontal };
      const v = { x: yAxis.x * (1 + vertical) - x * vertical, y: yAxis.y * (1 + vertical) - y * vertical };
      const denominator = cross(u, v);
      const px = (x * v.y - y * v.x) / denominator * marks.width;
      const py = (y * u.x - x * u.y) / denominator * marks.height;
      if (!Number.isFinite(px) || !Number.isFinite(py)) return;
      return {
        x: Math.max(-margin, Math.min(marks.width + margin, px)),
        y: Math.max(-margin, Math.min(marks.height + margin, py)),
        pressure: event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 0.5,
      };
    };
  }

  function paintDebris(time) {
    const dt = Math.max(0, (time - frameTime) / 1000);
    frameTime = time;
    dust.clearRect(0, 0, debris.width, debris.height);
    if (reducedMotion.matches) flakes.length = 0;

    for (let i = flakes.length - 1; i >= 0; i--) {
      const piece = flakes[i];
      piece.age += dt;
      if (piece.age >= piece.life) {
        flakes.splice(i, 1);
        continue;
      }
      piece.vx *= Math.exp(-5 * dt);
      piece.vy = piece.vy * Math.exp(-4 * dt) + 135 * brushScale * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      dust.save();
      dust.globalAlpha = Math.min(1, (piece.life - piece.age) * 4);
      dust.translate(piece.x, piece.y);
      dust.rotate(piece.angle + piece.age * piece.spin);
      dust.fillStyle = piece.color;
      dust.fillRect(-piece.size * 0.5, -piece.size * 0.18, piece.size, piece.size * 0.36);
      dust.restore();
    }
  }

  function paintMarks() {
    brush.clearRect(0, 0, marks.width, marks.height);
    brush.drawImage(saved, 0, 0);
    brush.strokeStyle = resultPattern ?? revealColor;
    brush.lineCap = "butt";
    brush.lineJoin = "round";
    for (const strand of strands) {
      if (!strand.end) continue;
      const path = new Path2D(strand.path);
      path.lineTo(strand.end.x, strand.end.y);
      brush.lineWidth = strand.width;
      brush.stroke(path);
    }
    marksChanged = false;
    coverageChanged = true;
  }

  function getFacePixels() {
    if (facePixels) return facePixels;
    const { width, height } = sample;
    const radius = parseFloat(getComputedStyle(area).borderTopLeftRadius) * width / Math.max(1, area.clientWidth) || 0;
    facePixels = [];
    for (let y = 0; y < height; y++) {
      const dy = Math.max(0, radius - y - 0.5, y + 0.5 - (height - radius));
      for (let x = 0; x < width; x++) {
        const dx = Math.max(0, radius - x - 0.5, x + 0.5 - (width - radius));
        if (dx * dx + dy * dy <= radius * radius) facePixels.push((y * width + x) * 4 + 3);
      }
    }
    return facePixels;
  }

  function measureCoverage() {
    if (!sampler) return;
    const { width, height } = sample;
    const included = getFacePixels();
    sampler.clearRect(0, 0, width, height);
    sampler.drawImage(marks, 0, 0, width, height);
    const pixels = sampler.getImageData(0, 0, width, height).data;
    let exposed = 0;
    for (const alpha of included) exposed += pixels[alpha];
    if (included.length) return { pixels, ratio: exposed / (included.length * 255) };
  }

  function checkCoverage(time) {
    coverageChanged = false;
    coverageTime = time;
    const coverage = measureCoverage();
    if (coverage && coverage.ratio >= revealThreshold) revealResult(time, coverage.pixels);
  }

  function revealResult(time, pixels) {
    if (area.hasAttribute("data-revealed")) return;
    area.setAttribute("data-revealed", "");
    stop();
    onRevealStart();
    if (!brush || reducedMotion.matches) {
      finishReveal();
      return;
    }
    reveal = makeReveal(time, pixels);
    if (!frame) {
      frameTime = time ?? performance.now();
      frame = requestAnimationFrame(render);
    }
  }

  function makeReveal(time, pixels) {
    const direction = strokeDirection ?? { x: 1, y: 0 };
    const normal = { x: -direction.y, y: direction.x };
    const along = (x, y) => x * direction.x + y * direction.y;
    const across = (x, y) => x * normal.x + y * normal.y;
    const { width, height } = marks;
    const entry = Math.min(0, along(width, 0), along(0, height), along(width, height)) - 65 * brushScale;
    const exit = Math.max(0, along(width, 0), along(0, height), along(width, height)) + 36 * brushScale;
    const firstLine = Math.min(0, across(width, 0), across(0, height), across(width, height)) - 2;
    const lastLine = Math.max(0, across(width, 0), across(0, height), across(width, height)) + 2;
    const center = previous ? across(previous.x, previous.y) : across(width / 2, height / 2);
    const offsetAt = (line) => {
      const distance = (line - center) / (160 * brushScale);
      return brushScale * (34 * Math.exp(-distance * distance)
        + 7 * Math.sin(line / (24 * brushScale)) + 5 * Math.sin(line / (2.7 * brushScale)));
    };
    const steps = Math.ceil((lastLine - firstLine) / (3.2 * brushScale));
    const edge = Array.from({ length: steps + 1 }, (_, index) => {
      const line = firstLine + (lastLine - firstLine) * index / steps;
      return { line, offset: offsetAt(line) };
    });

    const included = getFacePixels();
    const coated = pixels ? included.filter(index => pixels[index] < 150) : included;
    const stride = Math.max(1, Math.ceil(coated.length / 52));
    const chips = [];
    for (let index = 0; index < coated.length; index += stride) {
      const pixel = (coated[index + Math.floor(Math.random() * Math.min(stride, coated.length - index))] - 3) / 4;
      const x = (pixel % sample.width + 0.5) * width / sample.width;
      const y = (Math.floor(pixel / sample.width) + 0.5) * height / sample.height;
      chips.push({ x, y, at: along(x, y) - offsetAt(across(x, y)) });
    }
    chips.sort((a, b) => a.at - b.at);
    return {
      lastFrame: time, elapsed: 0, automatic: time === undefined,
      direction, normal, entry, exit, firstLine, lastLine, edge, chips, nextChip: 0,
    };
  }

  function finishReveal() {
    if (brush) {
      brush.drawImage(getArtwork(), 0, 0);
    }
    reveal = null;
    onRevealComplete();
  }

  function paintReveal(time) {
    const elapsed = Math.max(0, time - (reveal.lastFrame ?? time));
    reveal.lastFrame = time;
    // Keep the automatic sweep visible even when the browser drops frames.
    reveal.elapsed += reveal.automatic ? Math.min(elapsed, revealDuration / 5) : elapsed;
    const progress = Math.min(1, reveal.elapsed / revealDuration);
    if (progress === 1 || reducedMotion.matches) {
      finishReveal();
      return;
    }
    const { direction, normal, entry, exit, firstLine, lastLine, edge, chips } = reveal;
    const advance = entry + (exit - entry) * (1 - (1 - progress) ** 1.6);
    brush.save();
    brush.transform(direction.x, direction.y, normal.x, normal.y, 0, 0);
    brush.beginPath();
    brush.moveTo(entry, firstLine);
    for (const { line, offset } of edge) brush.lineTo(advance + offset, line);
    brush.lineTo(entry, lastLine);
    brush.closePath();
    brush.restore();
    brush.fillStyle = resultPattern ?? revealColor;
    brush.fill();

    while (reveal.nextChip < chips.length && chips[reveal.nextChip].at <= advance) {
      if (dust) {
        const chip = chips[reveal.nextChip];
        emitFlake(chip.x, chip.y, direction);
      }
      reveal.nextChip++;
    }
  }

  function render(time) {
    if (marksChanged) paintMarks();
    if (coverageChanged && time - coverageTime >= 90) checkCoverage(time);
    if (reveal) paintReveal(time);
    if (dust) paintDebris(time);
    frame = coverageChanged || reveal || flakes.length ? requestAnimationFrame(render) : 0;
  }

  function scatter(from, to, distance, tangent) {
    if (!dust || reducedMotion.matches) return;
    const count = Math.min(22, Math.round(distance / (4.5 * brushScale)));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const offset = random(-21, 21) * nibScale;
      emitFlake(from.x + (to.x - from.x) * t - tangent.y * offset,
        from.y + (to.y - from.y) * t + tangent.x * offset, tangent);
    }
  }

  function emitFlake(x, y, direction) {
    const speed = random(25, 100);
    if (flakes.length >= 160) flakes.shift();
    flakes.push({
      x, y,
      vx: (direction.x * speed + random(-31, 31)) * brushScale,
      vy: (direction.y * speed + random(-29, 21)) * brushScale,
      size: random(1.3, 4.3) * brushScale * 3,
      angle: random(0, Math.PI),
      spin: random(-9, 9),
      color: colors[Math.floor(Math.random() * colors.length)],
      age: 0, life: random(0.27, 0.59),
    });
  }

  function offsetPoint(point, direction, strand, lead, distance) {
    const spread = (0.77 + 0.23 * Math.min(1, distance / (28 * brushScale))) * (0.85 + point.pressure * 0.3);
    const offset = strand.offset
      + Math.sin((point.x * 0.096 + point.y * 0.071) / brushScale + strand.phase) * strand.grain;
    return {
      x: point.x + nib.x * offset * spread + direction.x * lead,
      y: point.y + nib.y * offset * spread + direction.y * lead,
    };
  }

  function scratch(next) {
    if (!next) return;
    const movement = delta(next, previous);
    const distance = Math.hypot(movement.x, movement.y);
    if (distance < 0.55 * brushScale) return;
    const direction = { x: movement.x / distance, y: movement.y / distance };
    const nextLength = strokeLength + distance;
    const sameHeading = strokeDirection && strokeDirection.x * direction.x + strokeDirection.y * direction.y > 0.35;
    if (sameHeading) {
      const weight = Math.exp(-distance / (24 * brushScale));
      const x = strokeDirection.x * weight + direction.x * (1 - weight);
      const y = strokeDirection.y * weight + direction.y * (1 - weight);
      const length = Math.hypot(x, y);
      strokeDirection = { x: x / length, y: y / length };
    } else {
      strokeDirection = direction;
    }

    for (const strand of strands) {
      const from = strand.end ?? offsetPoint(previous, direction, strand, strand.start, strokeLength);
      const to = offsetPoint(next, direction, strand, strand.tip, nextLength);
      if (!strand.end) strand.path.moveTo(from.x, from.y);
      strand.path.quadraticCurveTo(from.x, from.y, (from.x + to.x) / 2, (from.y + to.y) / 2);
      strand.end = to;
    }

    if (strokeLength === 0) onStrokeStart();
    scatter(previous, next, distance, direction);
    strokeLength = nextLength;
    previous = next;
    marksChanged = true;
    if (!frame) {
      frameTime = performance.now();
      frame = requestAnimationFrame(render);
    }
  }

  function stop() {
    if (pointer === null) return;
    const id = pointer;
    pointer = null;
    if (strokeLength > 0 && !area.hasAttribute("data-revealed")) {
      if (marksChanged) paintMarks();
      savedMarks.clearRect(0, 0, saved.width, saved.height);
      savedMarks.drawImage(marks, 0, 0);
    }
    strands = [];
    if (area.hasPointerCapture(id)) area.releasePointerCapture(id);
    onScratchChange(false);
    if (coverageChanged) checkCoverage(performance.now());
  }

  area.addEventListener("pointerdown", (event) => {
    if (!brush || !savedMarks || !isEnabled() || area.hasAttribute("data-revealed") || event.button !== 0 || !event.isPrimary || pointer !== null) return;
    event.preventDefault();
    pointer = event.pointerId;
    strokeLength = 0;
    strokeDirection = null;
    onScratchChange(true);
    previous = mapPointer()(event);
    if (!previous) {
      stop();
      return;
    }
    strands = bristles.map(([offset, width]) => ({
      path: new Path2D(),
      offset: (offset + random(-0.27, 0.27)) * nibScale,
      width: width * random(0.93, 1.07) * nibScale,
      start: (offset * 0.08 + random(-1.5, 1.8)) * nibScale,
      tip: (offset * 0.13 + random(-1, 2.8)) * nibScale,
      grain: random(0.05, 0.25) * brushScale,
      phase: random(0, Math.PI * 2),
    }));
    area.setPointerCapture(pointer);
  });

  area.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    event.stopPropagation();
    const project = mapPointer();
    const points = event.getCoalescedEvents?.() ?? [];
    for (const sample of points) scratch(project(sample));
    scratch(project(event));
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    area.addEventListener(type, (event) => {
      if (event.pointerId === pointer) stop();
    });
  }

  area.addEventListener("click", event => event.stopPropagation());

  return { stop, revealResult, refreshArtwork };
}
