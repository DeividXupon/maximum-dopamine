function createPackTear(pack, foil, shine, { width, height }) {
  const handle = pack.querySelector(".pack__cut-mark");
  const canvas = pack.querySelector(".pack__tear-effects");
  const status = pack.parentElement.querySelector(".pack__status");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const tearLight = createTearLight(ctx, edgeY, width, reducedMotion);
  const openingEffects = createPackOpening(pack, width, height, edgeY, paintFoilSlice, reducedMotion);
  const tearY = height * 0.109;
  const rollRise = 0.5;
  const padX = width * 0.60;
  const padY = height * 0.62;
  const effectWidth = width * 2.2;
  const effectHeight = height * 2.02;
  const backing = document.createElement("canvas");
  const backingContext = backing.getContext("2d");

  let frame = 0;
  let lastTime = 0;
  let packWidth = pack.clientWidth;
  let progress = 0;
  let target = 0;
  let pullY = 0;
  let cachedStrip;
  let cachedMouth;
  let mouthGradient;
  let renderRevision = 0;
  let pointer = null;
  let open = false;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function edgeY(x) {
    const phase = Math.PI * x / width;
    return tearY + 6.8 * Math.sin(phase) + 3 * Math.sin(phase * 2);
  }

  function edgePoints(end, start = 0) {
    const length = end - start;
    const steps = Math.max(1, Math.ceil(length / 11));
    return Array.from({ length: steps + 1 }, (_, index) => {
      const x = start + length * index / steps;
      return [x, edgeY(x)];
    });
  }

  function clipWrapper() {
    const extent = progress * width;
    const border = edgePoints(extent).map(([x, y]) => `${x * 100 / width}% ${y * 100 / height}%`);
    if (progress < 1) border.push(`${progress * 100}% 0%`, "100% 0%");
    const clip = `polygon(${[...border, "100% 100%", "0% 100%"].join(", ")})`;
    foil.style.clipPath = clip;
    shine.style.clipPath = clip;
    pack.style.setProperty("--cut-tip-x", `${progress * 100}%`);
    pack.style.setProperty("--cut-tip-y", `${edgeY(extent) * 100 / height}%`);
    if (pack.dataset.cutState !== "partial") {
      pack.dataset.cutState = "partial";
      handle.setAttribute("aria-label", "Continuar o corte do lacre");
      handle.setAttribute("aria-description", "Arraste a partir da ponta do corte ou pressione Enter.");
    }
  }

  function mouthGeometry(extent) {
    if (cachedMouth?.extent === extent) return cachedMouth;
    const left = Math.min(6.4, extent * 0.22);
    const right = Math.min(width - 6.4, extent);
    const span = right - left;
    const radius = Math.min(7.2, span * 0.22);
    const opening = Math.min(20, span * 0.2);
    const endDepth = Math.min(5.6, opening * 0.7);
    const edge = edgePoints(right - radius, left + radius);
    const [startX, startY] = edge[0];
    const [endX, endY] = edge.at(-1);
    const back = edge.map(([x, y]) => {
      const distance = (x - startX) / (endX - startX);
      const depth = endDepth + (opening - endDepth) * Math.sin(Math.PI * distance) ** 2;
      return [x, y - depth];
    });
    cachedMouth = {
      extent, left, right, opening, endDepth, edge, startX, startY, endX, endY, back, lip: edgePoints(right, left),
    };
    return cachedMouth;
  }

  function paintMouth(extent) {
    if (extent < 8) return;
    const { left, right, opening, endDepth, edge, startX, startY, endX, endY, back, lip } = mouthGeometry(extent);
    if (mouthGradient?.opening !== opening || mouthGradient.revision !== renderRevision) {
      const fill = ctx.createLinearGradient(0, tearY - opening, 0, tearY + 2);
      fill.addColorStop(0, "#789bd6");
      fill.addColorStop(0.29, "#172c63");
      fill.addColorStop(0.7, "#050c25");
      fill.addColorStop(1, "#263e83");
      mouthGradient = { opening, revision: renderRevision, fill };
    }
    ctx.beginPath();
    ctx.moveTo(...back[0]);
    for (const point of back.slice(1)) ctx.lineTo(...point);
    ctx.quadraticCurveTo(right, endY - endDepth, right, endY - endDepth / 2);
    ctx.quadraticCurveTo(right, endY, endX, endY);
    for (let i = edge.length - 2; i >= 0; i--) ctx.lineTo(...edge[i]);
    ctx.quadraticCurveTo(left, startY, left, startY - endDepth / 2);
    ctx.quadraticCurveTo(left, startY - endDepth, startX, startY - endDepth);
    ctx.closePath();
    ctx.fillStyle = mouthGradient.fill;
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "#81a6dd73";
    ctx.stroke();

    tearLight.paintBeam(lip, opening, renderRevision);
    if (!open && !reducedMotion.matches) tearLight.paintSeam(lip, renderRevision);

    ctx.beginPath();
    ctx.moveTo(left, startY - endDepth / 2);
    ctx.quadraticCurveTo(left, startY, startX, startY);
    for (const point of edge.slice(1)) ctx.lineTo(...point);
    ctx.quadraticCurveTo(right, endY, right, endY - endDepth / 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#b3d0f7a6";
    ctx.stroke();
  }

  function foilBacking() {
    const rows = Math.ceil(foil.height * (tearY + 12) / height);
    if (backing.width === foil.width && backing.height === rows) return backing;

    backing.width = foil.width;
    backing.height = rows;
    backingContext.drawImage(foil, 0, 0, foil.width, rows, 0, 0, foil.width, rows);
    // Tint the reverse without filling in the gaps between the original crimp teeth.
    backingContext.globalCompositeOperation = "source-atop";
    const tint = backingContext.createLinearGradient(0, 0, 0, rows);
    tint.addColorStop(0, "#a9c8efa8");
    tint.addColorStop(0.24, "#e1edffd1");
    tint.addColorStop(0.61, "#8eacd0bb");
    tint.addColorStop(1, "#4b6596b0");
    backingContext.fillStyle = tint;
    backingContext.fillRect(0, 0, backing.width, rows);
    return backing;
  }

  function stripCurve(extent, lift) {
    const rootY = edgeY(extent) / 2;
    const feed = Math.min(24, extent * 0.21);
    const wound = extent - feed;
    const coilX = extent - feed * 0.86;
    const innerRadius = 6;
    const turnSpacing = 1.27;
    const angleAt = (length) =>
      (Math.sqrt(innerRadius ** 2 + 2 * turnSpacing * length) - innerRadius) / turnSpacing;
    const outerAngle = angleAt(wound);
    const outerRadius = innerRadius + turnSpacing * outerAngle;

    // Wind the free end inward and leave a short feed attached to the cut.
    return (length) => {
      if (length >= wound) {
        const t = (length - wound) / feed;
        return {
          x: coilX + (extent - coilX) * t,
          y: rootY - lift * (1 - t * t * (3 - 2 * t)),
          z: 0,
          axisX: 0.14 * (1 - t),
          axisY: 0.9 + 0.1 * t,
        };
      }
      const angle = angleAt(length);
      const radius = innerRadius + turnSpacing * angle;
      const phase = angle - outerAngle - Math.PI / 2;
      const z = outerRadius + radius * Math.sin(phase);
      return {
        x: coilX + radius * Math.cos(phase) + z * 0.28,
        y: rootY - lift - z * 0.41 * rollRise,
        z,
        axisX: 0.14,
        axisY: 0.9,
      };
    };
  }

  function paintFoilSlice(context, start, sliceWidth, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const cutHeight = edgeY(start + sliceWidth / 2);
    const sourceScale = foil.width / width;
    context.save();
    context.transform(dx / sliceWidth, dy / sliceWidth, a.axisX, a.axisY,
      a.x - a.axisX * cutHeight / 2, a.y - a.axisY * cutHeight / 2);
    const face = dx * a.axisY - dy * a.axisX >= 0 ? foil : foilBacking();
    context.drawImage(face, start * sourceScale, 0, sliceWidth * sourceScale,
      foil.height * cutHeight / height, 0, 0, sliceWidth + 0.55, cutHeight);
    context.fillStyle = "#bed9ffa0";
    context.fillRect(0, cutHeight - 0.95, sliceWidth + 0.55, 0.95);
    context.restore();
  }

  function paintStrip(extent, lift) {
    if (extent < 2) return;
    if (cachedStrip?.extent !== extent || cachedStrip.lift !== lift) {
      const point = stripCurve(extent, lift);
      const slices = Math.ceil(extent / 3);
      const sliceWidth = extent / slices;
      const segments = [];
      let a = point(0);
      for (let index = 0; index < slices; index++) {
        const b = point((index + 1) * sliceWidth);
        segments.push({ start: index * sliceWidth, a, b, depth: (a.z + b.z) / 2 });
        a = b;
      }
      // Near turns cover the layers behind them.
      segments.sort((left, right) => left.depth - right.depth);
      cachedStrip = { extent, lift, sliceWidth, segments };
    }
    const { sliceWidth, segments } = cachedStrip;
    for (const { start, a, b } of segments) {
      paintFoilSlice(ctx, start, sliceWidth, a, b);
    }
  }

  function stripLift(extent) {
    return clamp(extent * 0.115 - pullY * 0.11, 0, Math.min(14, extent * 0.19)) * rollRise;
  }

  function render() {
    if (!progress || !packWidth) return;
    canvas.hidden = false;
    const scale = Math.min(devicePixelRatio || 1, 2) * packWidth / width;
    const pixelWidth = Math.ceil(effectWidth * scale);
    const pixelHeight = Math.ceil(effectHeight * scale);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      renderRevision++;
    }
    ctx.resetTransform();
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.setTransform(pixelWidth / effectWidth, 0, 0, pixelHeight / effectHeight,
      padX * pixelWidth / effectWidth, padY * pixelHeight / effectHeight);
    const extent = progress * width;
    paintMouth(extent);
    if (!open) paintStrip(extent, stripLift(extent));
    tearLight.paintWisps();
  }

  canvas.addEventListener("contextrestored", () => { renderRevision++; });

  function release() {
    packAudio.stop("tear");
    const wasTearing = pack.hasAttribute("data-tearing");
    pack.removeAttribute("data-tearing");
    pack.removeAttribute("data-cut-ready");
    if (open) handle.disabled = true;
    if (wasTearing) pack.dispatchEvent(new Event("pack-tear-end"));
  }

  function finishCut() {
    open = true;
    packAudio.stop("tear");
    packAudio.play("pop");
    pack.dataset.cutState = "open";
    pack.removeAttribute("data-cut-ready");
    pack.setAttribute("aria-label", "Pacote aberto da Brasil Bitcoin");
    status.textContent = "Pacote aberto. Quatro raspadinhas.";
    setScratchGuidance();
    openingEffects.start(stripCurve(width, stripLift(width)), pointer);
    if (!pointer) release();
  }

  function tick(time) {
    frame = 0;
    const dt = Math.max(0, (time - lastTime) / 1000) || 0.016;
    lastTime = time;
    if (progress !== target) {
      progress += (target - progress) * (reducedMotion.matches ? 1 : 1 - Math.exp(-20 * dt));
      if (target - progress < 0.0025) progress = target;
      clipWrapper();
      if (progress === 1 && !open) finishCut();
    }

    const lightAnimating = tearLight.update(dt, progress);
    render();
    if (progress !== target || lightAnimating) frame = requestAnimationFrame(tick);
  }

  function schedule() {
    if (frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function nearCutMark(event) {
    const bounds = handle.getBoundingClientRect();
    return event.clientX >= bounds.left - 14 && event.clientX <= bounds.right + 17
      && event.clientY >= bounds.top - 13 && event.clientY <= bounds.bottom + 13;
  }

  pack.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointer || open || !nearCutMark(event)) return;
    event.preventDefault();
    const bounds = pack.getBoundingClientRect();
    pointer = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, bounds, scale: width / bounds.width, start: target,
    };
    pack.setPointerCapture(pointer.id);
    pack.dataset.tearing = "";
    pack.dispatchEvent(new Event("pack-tear-start"));
  });

  pack.addEventListener("pointermove", (event) => {
    if (!pointer && !open) pack.toggleAttribute("data-cut-ready", nearCutMark(event));
    if (event.pointerId !== pointer?.id) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pullY = (pointer.y - pointer.startY) * pointer.scale;
    if (open) {
      openingEffects.move(pointer.x, pointer.y);
      return;
    }
    const reached = pointer.start + (pointer.x - pointer.startX) * pointer.scale / width;
    if (reached > target) packAudio.move("tear");
    target = Math.max(target, reached >= 0.7 ? 1 : reached);
    if (target > 0) schedule();
  });

  function stopDrag(event) {
    if (event.pointerId !== pointer?.id) return;
    pointer = null;
    openingEffects.release();
    release();
  }
  pack.addEventListener("pointerup", stopDrag);
  pack.addEventListener("pointercancel", stopDrag);
  pack.addEventListener("lostpointercapture", stopDrag);
  pack.addEventListener("pointerleave", () => pack.removeAttribute("data-cut-ready"));

  handle.addEventListener("click", (event) => {
    if (event.detail || open || pointer) return;
    pack.dataset.tearing = "";
    pack.dispatchEvent(new Event("pack-tear-start"));
    target = 1;
    schedule();
  });
  reducedMotion.addEventListener("change", schedule);

  return () => {
    packWidth = pack.clientWidth;
    render();
  };
}
