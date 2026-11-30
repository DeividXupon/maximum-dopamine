const scratchAmountFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });
const scratchValueFormat = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function paintDisplayPattern(context, pattern, width, height) {
  if (pattern === "dots") {
    context.fillStyle = "#fffef0b8";
    context.beginPath();
    for (let y = 22; y < height; y += 34) {
      for (let x = 19; x < width; x += 34) {
        context.moveTo(x + 2.8, y);
        context.arc(x, y, 2.8, 0, 2 * Math.PI);
      }
    }
    context.fill();
    return;
  }

  if (pattern === "rays") {
    const x = width * 0.48;
    const y = height * 0.49;
    const radius = Math.hypot(width, height);
    const count = 32;
    const step = 2 * Math.PI / count;
    context.fillStyle = "#fff0be58";
    context.beginPath();
    for (let ray = 0; ray < count; ray += 2) {
      const start = ray * step - 0.08;
      context.moveTo(x, y);
      context.arc(x, y, radius, start, start + step);
      context.closePath();
    }
    context.fill();
    return;
  }

  if (pattern === "ripples") {
    const x = width * 0.53;
    const y = height * 0.48;
    context.strokeStyle = "#fff5e451";
    context.lineWidth = 31;
    context.beginPath();
    for (let radius = 57; radius < Math.hypot(width, height); radius += 66) {
      context.moveTo(x + radius, y);
      context.arc(x, y, radius, 0, 2 * Math.PI);
    }
    context.stroke();
    return;
  }

  const slant = height * 1.08;
  context.strokeStyle = "#fffce642";
  context.lineWidth = 1.8;
  context.beginPath();
  for (let x = -slant; x < width + slant; x += 59) {
    context.moveTo(x, 0);
    context.lineTo(x + slant, height);
    context.moveTo(x, 0);
    context.lineTo(x - slant, height);
  }
  context.stroke();
}

function createScratchResult({ coin, value, amount, color }, { width, height }, pattern, onArtworkChange) {
  const artwork = document.createElement("canvas");
  artwork.width = width;
  artwork.height = height;
  const context = artwork.getContext("2d");
  const backdrop = document.createElement("canvas");
  backdrop.width = width;
  backdrop.height = Math.ceil(height * 628 / 960);
  const backdropContext = backdrop.getContext("2d");
  const scaleX = width / 672;
  const scaleY = height / 960;
  // Include the previous and next coin, plus one pixel for filtering at the edges.
  const coinLeft = Math.max(0, Math.floor(57 * scaleX) - 1);
  const coinTop = Math.max(0, Math.floor(41 * scaleY) - 1);
  const coinWidth = Math.min(width, Math.ceil(615 * scaleX) + 1) - coinLeft;
  const coinHeight = Math.min(backdrop.height, Math.ceil(611 * scaleY) + 1) - coinTop;
  const quantity = scratchAmountFormat.format(amount);
  const price = scratchValueFormat.format(value);
  const tint = typeof color === "string" && /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
    ? `#${color.replace(/^#/, "")}` : "#4068be";
  const icon = new Image();
  icon.src = `assets/coins/${encodeURIComponent(coin.toLowerCase())}.png`;
  let renderCoin;
  let animatedTarget;
  let restoreFull = true;
  const invalidateBackdrop = () => { restoreFull = true; };

  function draw() {
    if (!context) return;
    context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    context.fillStyle = tint;
    context.fillRect(0, 0, 672, 960);

    context.fillStyle = "#10182c99";
    context.fillRect(0, 0, 672, 960);

    context.save();
    context.beginPath();
    context.roundRect(33, 35, 606, 592, 28);
    context.clip();
    context.fillStyle = tint;
    context.fillRect(33, 35, 606, 592);

    const light = context.createRadialGradient(238, 139, 5, 286, 235, 500);
    light.addColorStop(0, "#fff6ef72");
    light.addColorStop(0.46, "#ffffff12");
    light.addColorStop(1, "#080d3b8c");
    context.fillStyle = light;
    context.fillRect(33, 35, 606, 592);

    context.save();
    context.translate(33, 35);
    paintDisplayPattern(context, pattern, 606, 592);
    context.restore();

    const floor = context.createLinearGradient(0, 440, 0, 627);
    floor.addColorStop(0, "#070b2900");
    floor.addColorStop(1, "#080b2b52");
    context.fillStyle = floor;
    context.fillRect(33, 440, 606, 187);

    const shadow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, "#080d3b76");
    shadow.addColorStop(1, "#080d3b00");
    context.save();
    context.translate(348, 550);
    context.scale(192, 45);
    context.fillStyle = shadow;
    context.fillRect(-1, -1, 2, 2);
    context.restore();

    context.restore();

    context.textBaseline = "middle";
    context.textAlign = "left";
    context.fillStyle = "#ffffff";
    context.font = "650 76px Inter, system-ui, sans-serif";
    context.fillText(coin, 49, 720, 307);

    context.font = "580 42px Inter, system-ui, sans-serif";
    const priceWidth = Math.min(229, context.measureText(price).width) + 44;
    const pillLeft = 623 - priceWidth;
    context.fillStyle = "#0912325c";
    context.beginPath();
    context.roundRect(pillLeft, 689, priceWidth, 62, 15);
    context.fill();
    context.fillStyle = "#fff";
    context.textAlign = "center";
    context.fillText(price, pillLeft + priceWidth / 2, 721, priceWidth - 44);

    context.fillStyle = "#ffffff45";
    context.fillRect(49, 795, 574, 2);
    context.fillStyle = "#e7edff";
    context.textAlign = "left";
    context.font = "480 37px Inter, system-ui, sans-serif";
    context.fillText("Quantidade", 49, 865, 217);
    context.fillStyle = "#ffffff";
    context.textAlign = "right";
    context.font = "570 48px Inter, system-ui, sans-serif";
    context.fillText(quantity, 623, 864, 330);

    backdropContext?.drawImage(artwork, 0, 0);
    paintCoin(context, renderCoin?.(0, 0, 0));
  }

  function paintCoin(target, portrait, x = 0, y = 0) {
    if (portrait) {
      target.drawImage(portrait, 68 + x, 58 + y, 536, 536);
    } else if (icon.complete && icon.naturalWidth) {
      target.drawImage(icon, 174, 159, 324, 324);
    }
  }

  function animate(seconds, index, visible) {
    const target = visible ?? context;
    if (!renderCoin || !target || !backdropContext) return;
    const phase = seconds * 0.8 + index * 1.19;
    const strength = Math.min(1, seconds * 1.5);
    const sweep = Math.sin(phase);
    const pitch = 0.19 * Math.sin(phase + 0.8) * strength;
    const yaw = 0.43 * sweep * strength;
    const roll = 0.09 * Math.sin(phase * 0.72 - 0.7) * strength;
    const portrait = renderCoin(pitch, yaw, roll);
    if (!portrait) return;
    if (target !== animatedTarget) {
      animatedTarget?.canvas.removeEventListener("contextrestored", invalidateBackdrop);
      target.canvas.addEventListener("contextrestored", invalidateBackdrop);
      animatedTarget = target;
      restoreFull = true;
    }
    target.save();
    target.resetTransform();
    if (restoreFull) {
      target.drawImage(backdrop, 0, 0);
      restoreFull = false;
    } else {
      target.drawImage(backdrop, coinLeft, coinTop, coinWidth, coinHeight, coinLeft, coinTop, coinWidth, coinHeight);
    }
    target.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    paintCoin(target, portrait, 11 * sweep * strength, -17 * Math.sin(phase * 1.3) * strength);
    target.restore();
    if (!visible) onArtworkChange(backdrop.height);
  }

  function refresh() {
    draw();
    onArtworkChange();
  }

  draw();
  const imageReady = icon.decode();
  Promise.allSettled([imageReady, document.fonts.load("500 38px Inter")]).then(refresh);
  imageReady.then(async () => {
    const { createScratchCoin } = await import("./scratch-coin-model.js?v=render-optimization-2");
    renderCoin = await createScratchCoin(icon, tint);
    if (renderCoin) refresh();
  }).catch((error) => {
    console.warn("Não foi possível exibir a moeda em 3D.", error);
  });
  return { artwork, animate, label: `${quantity} ${coin}, valor em reais ${price}` };
}
