function createScratchSurface(area, isEnabled, reducedMotion, {
  getArtwork, onScratchChange, onStrokeStart, onRevealStart, onRevealComplete,
}) {
  const marks = area.querySelector(".scratch-card__marks");
  const debris = area.querySelector(".scratch-card__debris");
  const corners = [...area.querySelectorAll(".scratch-card__corner")];
  const brush = marks.getContext("2d");
  const dust = debris.getContext("2d");
  const sampleWidth = 96;
  const sampleHeight = Math.round(sampleWidth * marks.height / marks.width);
  const revealColor = "#e3f0ff";
  const revealThreshold = 0.6;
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
  const nextEnd = { x: 0, y: 0 };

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
  let saved;
  let savedMarks;
  let sampler;
  let hasMarks = false;
  let hasSavedMarks = false;
  let savedArtworkHeight = 0;
  let hasDebris = false;
  let resultPattern;

  function getResultPattern() {
    if (resultPattern === undefined) resultPattern = brush.createPattern(getArtwork(), "no-repeat");
    return resultPattern ?? revealColor;
  }

  function recolorMarks(context, height) {
    const artwork = getArtwork();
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

  function refreshArtwork(height = getArtwork().height) {
    resultPattern = undefined;
    if (hasMarks) recolorMarks(brush, height);
    if (hasSavedMarks) savedArtworkHeight = Math.max(savedArtworkHeight, height);
  }

  function mapPointer() {
    // Invert the plane's projection so strokes stay under the pointer through 3D tilt.
    const [origin, top, left, far] = corners.map(corner => corner.getBoundingClientRect());
    const originX = origin.left;
    const originY = origin.top;
    const rightX = top.left - far.left;
    const rightY = top.top - far.top;
    const bottomX = left.left - far.left;
    const bottomY = left.top - far.top;
    const errorX = originX + far.left - top.left - left.left;
    const errorY = originY + far.top - top.top - left.top;
    const divisor = rightX * bottomY - rightY * bottomX;
    const horizontal = (errorX * bottomY - errorY * bottomX) / divisor;
    const vertical = (rightX * errorY - rightY * errorX) / divisor;
    const ux = (top.left - originX) * (1 + horizontal);
    const uy = (top.top - originY) * (1 + horizontal);
    const vx = (left.left - originX) * (1 + vertical);
    const vy = (left.top - originY) * (1 + vertical);

    return (event) => {
      const x = event.clientX - originX;
      const y = event.clientY - originY;
      const uX = ux - x * horizontal;
      const uY = uy - y * horizontal;
      const vX = vx - x * vertical;
      const vY = vy - y * vertical;
      const denominator = uX * vY - uY * vX;
      const px = (x * vY - y * vX) / denominator * marks.width;
      const py = (y * uX - x * uY) / denominator * marks.height;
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
    if (hasDebris) dust.clearRect(0, 0, debris.width, debris.height);
    hasDebris = false;
    if (reducedMotion.matches) flakes.length = 0;
    if (!flakes.length) return;
    const dampingX = Math.exp(-5 * dt);
    const dampingY = Math.exp(-4 * dt);
    const fall = 135 * brushScale * dt;

    for (let i = flakes.length - 1; i >= 0; i--) {
      const piece = flakes[i];
      piece.age += dt;
      if (piece.age >= piece.life) {
        flakes.splice(i, 1);
        continue;
      }
      piece.vx *= dampingX;
      piece.vy = piece.vy * dampingY + fall;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      if (!hasDebris) dust.save();
      dust.globalAlpha = Math.min(1, (piece.life - piece.age) * 4);
      dust.setTransform(1, 0, 0, 1, piece.x, piece.y);
      dust.rotate(piece.angle + piece.age * piece.spin);
      dust.fillStyle = piece.color;
      dust.fillRect(-piece.size * 0.5, -piece.size * 0.18, piece.size, piece.size * 0.36);
      hasDebris = true;
    }
    if (hasDebris) dust.restore();
  }

  function paintMarks() {
    brush.clearRect(0, 0, marks.width, marks.height);
    if (hasSavedMarks) {
      if (savedArtworkHeight) {
        recolorMarks(savedMarks, savedArtworkHeight);
        savedArtworkHeight = 0;
      }
      brush.drawImage(saved, 0, 0);
    }
    brush.strokeStyle = getResultPattern();
    brush.lineCap = "butt";
    brush.lineJoin = "round";
    for (const strand of strands) {
      const path = new Path2D(strand.path);
      path.lineTo(strand.end.x, strand.end.y);
      brush.lineWidth = strand.width;
      brush.stroke(path);
    }
    marksChanged = false;
    coverageChanged = true;
    hasMarks = true;
  }

  function getFacePixels() {
    if (facePixels) return facePixels;
    const radius = parseFloat(getComputedStyle(area).borderTopLeftRadius) * sampleWidth / Math.max(1, area.clientWidth) || 0;
    const radiusSquared = radius * radius;
    const horizontal = new Float64Array(sampleWidth);
    for (let x = 0; x < sampleWidth; x++) {
      const dx = Math.max(0, radius - x - 0.5, x + 0.5 - (sampleWidth - radius));
      horizontal[x] = dx * dx;
    }
    facePixels = [];
    for (let y = 0; y < sampleHeight; y++) {
      const dy = Math.max(0, radius - y - 0.5, y + 0.5 - (sampleHeight - radius));
      const vertical = dy * dy;
      for (let x = 0; x < sampleWidth; x++) {
        if (horizontal[x] + vertical <= radiusSquared) facePixels.push((y * sampleWidth + x) * 4 + 3);
      }
    }
    return facePixels;
  }

  function measureCoverage() {
    if (sampler === undefined) {
      const sample = document.createElement("canvas");
      sample.width = sampleWidth;
      sample.height = sampleHeight;
      sampler = sample.getContext("2d", { willReadFrequently: false });
    }
    if (!sampler) return;
    const included = getFacePixels();
    sampler.clearRect(0, 0, sampleWidth, sampleHeight);
    sampler.drawImage(marks, 0, 0, sampleWidth, sampleHeight);
    const pixels = sampler.getImageData(0, 0, sampleWidth, sampleHeight).data;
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
      const x = (pixel % sampleWidth + 0.5) * width / sampleWidth;
      const y = (Math.floor(pixel / sampleWidth) + 0.5) * height / sampleHeight;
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
      hasMarks = true;
    }
    saved = savedMarks = undefined;
    hasSavedMarks = false;
    sampler = undefined;
    facePixels = undefined;
    resultPattern = undefined;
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
    brush.fillStyle = getResultPattern();
    brush.fill();
    hasMarks = true;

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

  function writeOffsetPoint(output, point, direction, strand, lead, spread, phase) {
    const offset = strand.offset + Math.sin(phase + strand.phase) * strand.grain;
    output.x = point.x + nib.x * offset * spread + direction.x * lead;
    output.y = point.y + nib.y * offset * spread + direction.y * lead;
  }

  function scratch(next) {
    if (!next) return;
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.55 * brushScale) return;
    const direction = { x: dx / distance, y: dy / distance };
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

    const nextSpread = (0.77 + 0.23 * Math.min(1, nextLength / (28 * brushScale))) * (0.85 + next.pressure * 0.3);
    const nextPhase = (next.x * 0.096 + next.y * 0.071) / brushScale;
    const startsStroke = strokeLength === 0;
    const startSpread = startsStroke ? 0.77 * (0.85 + previous.pressure * 0.3) : 0;
    const startPhase = startsStroke ? (previous.x * 0.096 + previous.y * 0.071) / brushScale : 0;
    for (const strand of strands) {
      const from = strand.end;
      if (startsStroke) {
        writeOffsetPoint(from, previous, direction, strand, strand.start, startSpread, startPhase);
        strand.path.moveTo(from.x, from.y);
      }
      writeOffsetPoint(nextEnd, next, direction, strand, strand.tip, nextSpread, nextPhase);
      strand.path.quadraticCurveTo(from.x, from.y, (from.x + nextEnd.x) / 2, (from.y + nextEnd.y) / 2);
      from.x = nextEnd.x;
      from.y = nextEnd.y;
    }

    if (startsStroke) onStrokeStart();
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
    packAudio.stop("scratch");
    const id = pointer;
    pointer = null;
    if (strokeLength > 0 && !area.hasAttribute("data-revealed")) {
      if (marksChanged) paintMarks();
      savedMarks.clearRect(0, 0, saved.width, saved.height);
      savedMarks.drawImage(marks, 0, 0);
      hasSavedMarks = true;
      savedArtworkHeight = 0;
    }
    strands = [];
    if (area.hasPointerCapture(id)) area.releasePointerCapture(id);
    onScratchChange(false);
    if (coverageChanged) checkCoverage(performance.now());
  }

  area.addEventListener("pointerdown", (event) => {
    if (!brush || !isEnabled() || area.hasAttribute("data-revealed") || event.button !== 0 || !event.isPrimary || pointer !== null) return;
    if (!saved) {
      saved = document.createElement("canvas");
      saved.width = marks.width;
      saved.height = marks.height;
      savedMarks = saved.getContext("2d");
    }
    if (!savedMarks) return;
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
      end: { x: 0, y: 0 },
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
    const lengthBeforeMove = strokeLength;
    const project = mapPointer();
    const points = event.getCoalescedEvents?.() ?? [];
    for (const sample of points) scratch(project(sample));
    scratch(project(event));
    if (strokeLength > lengthBeforeMove) packAudio.move("scratch");
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    area.addEventListener(type, (event) => {
      if (event.pointerId === pointer) stop();
    });
  }

  area.addEventListener("click", event => event.stopPropagation());

  return { stop, revealResult, refreshArtwork };
}
