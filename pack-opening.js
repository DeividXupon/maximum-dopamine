function createPackOpening(pack, width, height, edgeY, paintFoilSlice, reducedMotion) {
  const stage = pack.closest(".stage");
  const surface = pack.querySelector(".pack__surface");
  const shadow = pack.parentElement.querySelector(".pack-shadow");
  const canvas = stage.querySelector(".pack-opening");
  const context = canvas.getContext("2d");
  const packResponse = JSON.parse(document.getElementById("scratch-pack-response").textContent);
  const revealCards = createScratchCards(stage, reducedMotion, packResponse.data, celebrate);
  const blues = ["#143abf", "#2754e5", "#3f76ff", "#6598ff", "#93bcff", "#c0dcff"];
  const confetti = [];
  const sliceCount = 32;
  const sliceWidth = width / sliceCount;
  const random = (min, max) => min + (max - min) * Math.random();
  let ribbon = null;
  let frame = 0;
  let lastTime = 0;
  let drop;
  let shadowFade;

  function addConfetti(piece) {
    confetti.push({
      ...piece,
      aspect: random(0.36, 0.92),
      rotation: random(-Math.PI, Math.PI),
      spin: random(-8, 8),
      flip: random(5, 12),
      color: blues[Math.floor(Math.random() * blues.length)],
    });
  }

  function scatter(bounds, stageBounds, scale) {
    const left = bounds.left - stageBounds.left;
    const top = bounds.top - stageBounds.top;
    const waves = [
      { count: 180, delay: 0, speed: 1130 },
      { count: 82, delay: 0.10, speed: 990 },
      { count: 58, delay: 0.22, speed: 850 },
    ];

    for (const { count, delay, speed } of waves) {
      for (let index = 0; index < count; index++) {
        const x = random(width * 0.12, width * 0.88);
        const angle = random(-2.97, -0.17);
        const velocity = random(260, speed) * scale;
        addConfetti({
          x: left + x * scale,
          y: top + (edgeY(x) - 5) * bounds.height / height,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity * 0.82 - 60 * scale,
          gravity: 910 * scale,
          age: -delay - random(0, 0.045),
          life: random(1.1, 1.8),
          size: random(3.8, 8) * scale,
        });
      }
    }
  }

  function celebrate() {
    if (!context || reducedMotion.matches) return;
    const { clientWidth: stageWidth, clientHeight: stageHeight } = stage;
    const size = Math.max(0.74, Math.min(1.18, stageWidth / 720));
    for (const direction of [1, -1]) {
      for (let index = 0; index < 72; index++) {
        const inset = random(4, Math.min(30, stageWidth * 0.09));
        addConfetti({
          x: direction === 1 ? inset : stageWidth - inset,
          y: stageHeight * random(0.72, 0.84),
          vx: direction * stageWidth * random(0.2, 0.63),
          vy: -stageHeight * random(0.46, 0.93),
          gravity: stageHeight * 1.12,
          age: -random(0, 0.19),
          life: random(1.1, 1.75),
          size: random(4.2, 8.4) * size,
        });
      }
    }
    showEffects();
  }

  function paintConfetti(elapsed, dt, ratio) {
    if (!confetti.length) return;
    const damping = Math.exp(-dt * 1.8);
    let remaining = confetti.length;
    let painted = false;
    let alpha;
    let color;
    for (let index = remaining - 1; index >= 0; index--) {
      const piece = confetti[index];
      piece.age += elapsed;
      if (piece.age >= piece.life) continue;
      // Compact toward the end without overwriting pieces we still need to visit.
      remaining--;
      if (remaining !== index) confetti[remaining] = piece;
      if (piece.age < 0) continue;

      piece.vx *= damping;
      piece.vy += piece.gravity * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      if (painted) context.setTransform(ratio, 0, 0, ratio, 0, 0);
      else {
        context.save();
        painted = true;
      }
      const opacity = Math.min(1, (piece.life - piece.age) * 3);
      if (opacity !== alpha) context.globalAlpha = alpha = opacity;
      context.translate(piece.x, piece.y);
      context.rotate(piece.rotation + piece.spin * piece.age);
      context.scale(Math.max(0.18, Math.abs(Math.cos(piece.rotation + piece.flip * piece.age))), piece.aspect);
      if (piece.color !== color) context.fillStyle = color = piece.color;
      context.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size);
    }
    if (painted) context.restore();
    if (remaining) {
      confetti.copyWithin(0, remaining);
      confetti.length -= remaining;
    }
  }

  function advanceRibbon(dt) {
    ribbon.age += dt;
    const { points, scale, pin, age } = ribbon;
    const end = points.at(-1);
    const grip = Math.exp(-10 * age);
    const anchorX = pin ? pin.x + pin.offsetX * grip : ribbon.anchorX;
    const anchorY = pin ? pin.y + pin.offsetY * grip : ribbon.anchorY;
    const unwindTime = 0.18;

    if (age < unwindTime) {
      const time = age / unwindTime;
      const unwind = time * time * (3 - 2 * time);
      const freeTime = pin ? 0 : age - ribbon.releasedAt;
      const driftX = anchorX + 110 * scale * freeTime;
      const driftY = anchorY + scale * (-36 * freeTime + 690 * freeTime ** 2);
      for (const [index, point] of points.entries()) {
        const tail = 1 - index / sliceCount;
        const distance = tail * width * scale;
        point.lastX = point.x;
        point.lastY = point.y;
        point.x = driftX + (point.startX - end.startX) * (1 - unwind) - distance * 0.91 * unwind;
        point.y = driftY + (point.startY - end.startY) * (1 - unwind) - distance * (0.12 + 0.14 * tail) * unwind;
      }
      return;
    }

    const damping = Math.exp(-3.1 * dt);
    const fall = dt * dt * 2300 * scale;
    for (const point of points) {
      const vx = (point.x - point.lastX) * damping;
      const vy = (point.y - point.lastY) * damping;
      point.lastX = point.x;
      point.lastY = point.y;
      point.x += vx;
      point.y += vy + fall;
    }

    if (pin) {
      end.x = anchorX;
      end.y = anchorY;
    }

    const rest = sliceWidth * scale;
    const bendRest = rest * 1.68;
    for (let iteration = 0; iteration < 9; iteration++) {
      for (let index = sliceCount - 1; index >= 0; index--) {
        const a = points[index];
        const b = points[index + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 1;
        const correction = (distance - rest) / distance;
        const heldEnd = pin && b === end;
        const weight = heldEnd ? 1 : 0.5;
        a.x += dx * correction * weight;
        a.y += dy * correction * weight;
        if (!heldEnd) {
          b.x -= dx * correction * 0.5;
          b.y -= dy * correction * 0.5;
        }

        // Foil bends along the ribbon without folding freely at every joint.
        if (index > 0) {
          const previous = points[index - 1];
          const spanX = b.x - previous.x;
          const spanY = b.y - previous.y;
          const span = Math.hypot(spanX, spanY) || 1;
          const bend = Math.max(0, (bendRest - span) / span) * 0.2;
          previous.x -= spanX * bend;
          previous.y -= spanY * bend;
          if (!heldEnd) {
            b.x += spanX * bend;
            b.y += spanY * bend;
          }
        }
      }
    }
  }

  function paintRibbon(elapsed, dt) {
    if (!ribbon.pin) ribbon.freeAge += elapsed;
    const steps = Math.max(1, Math.ceil(dt * 90));
    for (let step = 0; step < steps; step++) advanceRibbon(dt / steps);

    const { points, age, scale, freeAge } = ribbon;
    if (freeAge >= 1.55 || (!ribbon.pin && points.every(point => point.y > stage.clientHeight + 38))) {
      ribbon = null;
      return;
    }

    const turn = Math.min(1, age * 7);
    context.save();
    context.globalAlpha = Math.min(1, (1.55 - freeAge) / 0.33);
    for (let index = 0; index < sliceCount; index++) {
      const a = points[index];
      const b = points[index + 1];
      const previous = points[Math.max(0, index - 1)];
      const dx = b.x - previous.x;
      const dy = b.y - previous.y;
      const distance = Math.hypot(dx, dy) || 1;
      const thickness = scale * 0.76 * Math.cos(age * 3.6 + index * 0.032);
      paintFoilSlice(context, index * sliceWidth, sliceWidth, {
        x: a.x, y: a.y,
        axisX: a.axisX * (1 - turn) - dy / distance * thickness * turn,
        axisY: a.axisY * (1 - turn) + dx / distance * thickness * turn,
      }, b);
    }
    context.restore();
  }

  function render(time) {
    frame = 0;
    const elapsed = Math.max(0, (time - lastTime) / 1000);
    lastTime = time;
    const dt = Math.min(0.04, elapsed);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.ceil(stage.clientWidth * ratio);
    const pixelHeight = Math.ceil(stage.clientHeight * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, pixelWidth / ratio, pixelHeight / ratio);
    if (ribbon) paintRibbon(elapsed, dt);
    paintConfetti(elapsed, dt, ratio);

    if (ribbon || confetti.length) frame = requestAnimationFrame(render);
    else canvas.hidden = true;
  }

  function showEffects() {
    canvas.hidden = false;
    if (frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(render);
  }

  function start(curve, pointer) {
    const bounds = surface.getBoundingClientRect();
    const stageBounds = stage.getBoundingClientRect();
    revealCards(bounds.left - stageBounds.left + bounds.width / 2,
      bounds.top - stageBounds.top + edgeY(width / 2) * bounds.height / height);

    if (reducedMotion.matches) {
      pack.style.visibility = "hidden";
      shadow.style.visibility = "hidden";
      return;
    }

    if (context) {
      const scale = bounds.width / width;
      const scaleY = bounds.height / height;
      const points = Array.from({ length: sliceCount + 1 }, (_, index) => {
        const point = curve(index * sliceWidth);
        const x = bounds.left - stageBounds.left + point.x * scale;
        const y = bounds.top - stageBounds.top + point.y * scaleY;
        return { x, y, startX: x, startY: y, lastX: x, lastY: y,
          axisX: point.axisX * scale, axisY: point.axisY * scaleY };
      });
      const end = points.at(-1);
      const pin = pointer ? { x: pointer.x - stageBounds.left, y: pointer.y - stageBounds.top } : null;
      if (pin) {
        pin.offsetX = end.x - pin.x;
        pin.offsetY = end.y - pin.y;
      }
      ribbon = { points, scale, pin, age: 0, freeAge: 0, anchorX: end.x, anchorY: end.y, releasedAt: 0 };
      scatter(bounds, stageBounds, scale);
      showEffects();
    }

    const distance = stageBounds.bottom - bounds.top + bounds.width * 0.42;
    drop = pack.animate([
      { translate: "0 0", rotate: "0deg" },
      { translate: `${bounds.width * 0.13}px ${distance}px`, rotate: "9deg" },
    ], { duration: 570, easing: "cubic-bezier(.54, .05, .87, .47)", fill: "forwards" });
    shadowFade = shadow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" });
  }

  function move(x, y) {
    if (!ribbon?.pin) return;
    const bounds = stage.getBoundingClientRect();
    ribbon.pin.x = x - bounds.left;
    ribbon.pin.y = y - bounds.top;
  }

  function release() {
    if (!ribbon?.pin) return;
    const end = ribbon.points.at(-1);
    ribbon.anchorX = end.x;
    ribbon.anchorY = end.y;
    ribbon.releasedAt = ribbon.age;
    ribbon.pin = null;
  }

  reducedMotion.addEventListener("change", () => {
    if (!reducedMotion.matches) return;
    if (drop?.playState === "running") drop.finish();
    if (shadowFade?.playState === "running") shadowFade.finish();
    cancelAnimationFrame(frame);
    frame = 0;
    ribbon = null;
    confetti.length = 0;
    canvas.hidden = true;
  });

  return { start, move, release };
}
