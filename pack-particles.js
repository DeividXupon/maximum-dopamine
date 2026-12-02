function createTearLight(context, edgeY, width, reducedMotion) {
  const blues = ["#294ce1", "#486ef4", "#668cff", "#8dafff", "#bad5ff", "#e3f0ff"];
  const seamColors = [blues[0], blues[2], blues[5], blues[3], blues[1]];
  const wisps = [];
  const maxWisps = 15;
  const wispRampTime = 0.24;
  const beamIntensity = 3;
  const sampleInterval = 0.019;
  const maxSegments = 11;
  const random = (min, max) => min + Math.random() * (max - min);
  const beamStops = [
    [[0, "#c3deffe8"], [0.22, "#4d82ffd2"], [0.56, "#6ca4ff93"], [0.8, "#95bdff45"], [1, "#a4c5ff00"]],
    [[0, "#edf6fffc"], [0.08, "#cfe4fff4"], [0.28, "#709dffd0"], [0.66, "#88b2ff81"], [1, "#a4c5ff00"]],
  ].map(stops => stops.map(([position, color]) => [position, color.slice(0, 7), parseInt(color.slice(7), 16) / 255]));
  let wispRampAge = 0;
  let sparklePlayed = false;
  let beamOpacity = 0;
  let lastBeamOpacity;
  let beamColors;
  const beamGradients = [];
  let seamEdge;
  let seamTapers;
  let seamGradient;

  function paintBeam(edge, depth, revision) {
    if (!beamOpacity) return;
    if (lastBeamOpacity !== beamOpacity) {
      // Combine three light passes without redrawing either layer.
      beamColors = beamStops.map(stops => stops.map(([position, color, sourceAlpha]) => {
        const alpha = sourceAlpha * beamOpacity;
        const combined = 1 - (1 - alpha) ** beamIntensity;
        const opacity = Math.round(combined * 255).toString(16).padStart(2, "0");
        return [position, color + opacity];
      }));
      lastBeamOpacity = beamOpacity;
    }

    const [left, leftY] = edge[0];
    const [right] = edge.at(-1);
    const span = right - left;
    const inset = Math.min(6, depth * 0.42);
    const base = edgeY((left + right) / 2) - inset;
    const height = 31 + span * 0.43;
    const pixelScale = context.getTransform().a;

    context.save();

    function layer(index, reach, spread, blur) {
      const top = base - reach;
      const drift = -reach * 0.16;
      const stops = beamColors[index];
      let cached = beamGradients[index];
      if (!cached || cached.base !== base || cached.top !== top || cached.stops !== stops || cached.revision !== revision) {
        const fill = context.createLinearGradient(0, base, 0, top);
        for (const [position, color] of stops) fill.addColorStop(position, color);
        cached = { base, top, stops, revision, fill };
        beamGradients[index] = cached;
      }
      context.fillStyle = cached.fill;
      if ("filter" in context) context.filter = `blur(${blur * pixelScale}px)`;

      context.beginPath();
      context.moveTo(left, leftY - inset);
      for (let i = 1; i < edge.length; i++) {
        const [x, y] = edge[i];
        context.lineTo(x, y - inset);
      }
      const bendY = base - reach * 0.54;
      context.quadraticCurveTo(right + drift * 0.25 + spread * 0.3, bendY, right + drift + spread, top);
      context.lineTo(left + drift - spread, top);
      context.quadraticCurveTo(left + drift * 0.25 - spread * 0.3, bendY, left, leftY - inset);
      context.closePath();
      context.fill();
    }

    layer(0, height * 1.72, 23 + span * 0.27, 26);
    layer(1, height * 1.08, span * 0.025, 5);
    context.restore();
  }

  function paintSeam(edge, revision) {
    const left = edge[0][0];
    const right = edge.at(-1)[0];
    if (seamEdge !== edge) {
      seamEdge = edge;
      seamTapers = edge.map(([x]) => {
        const distance = (x - left) / (right - left);
        return 0.32 + 0.68 * Math.sin(distance * Math.PI) ** 0.45;
      });
    }
    if (seamGradient?.left !== left || seamGradient.right !== right || seamGradient.revision !== revision) {
      const fill = context.createLinearGradient(left, 0, right, 0);
      seamColors.forEach((color, index) => fill.addColorStop(index / (seamColors.length - 1), color));
      seamGradient = { left, right, revision, fill };
    }

    function ribbon(depth) {
      context.beginPath();
      context.moveTo(left, edge[0][1] + 0.6);
      for (let i = 1; i < edge.length; i++) {
        const [x, y] = edge[i];
        context.lineTo(x, y + 0.6);
      }
      for (let i = edge.length - 1; i >= 0; i--) {
        const [x, y] = edge[i];
        context.lineTo(x, y - depth * seamTapers[i]);
      }
      context.closePath();
      context.fill();
    }

    context.save();
    context.fillStyle = seamGradient.fill;
    if ("filter" in context) {
      const blur = 5 * context.getTransform().a;
      context.filter = `blur(${blur}px)`;
      context.globalAlpha = 0.88;
      ribbon(13);
      context.filter = `blur(${blur * 0.2}px)`;
    } else {
      context.globalAlpha = 0.19;
      ribbon(11);
      context.globalAlpha = 0.24;
      ribbon(8);
    }
    context.globalAlpha = 0.93;
    ribbon(4.4);
    context.restore();
  }

  function update(dt, progress) {
    if (reducedMotion.matches) {
      wisps.length = 0;
      wispRampAge = 0;
      beamOpacity = 0;
      return false;
    }
    for (let index = wisps.length - 1; index >= 0; index--) {
      const wisp = wisps[index];
      wisp.age += dt;
      if (wisp.age >= wisp.life) wisps.splice(index, 1);
    }

    const extent = progress * width;
    const beamOpen = extent > 8 && progress < 1;
    beamOpacity = beamOpen ? Math.min(1, (extent - 8) / 72) : Math.max(0, beamOpacity - dt * 3.2);

    if (beamOpen) {
      if (!sparklePlayed) {
        sparklePlayed = true;
        packAudio.play("sparkle");
      }
      wispRampAge = Math.min(wispRampTime, wispRampAge + dt);
      const targetCount = Math.floor(maxWisps * (wispRampAge / wispRampTime));
      while (wisps.length < targetCount) {
        const x = random(4, Math.min(extent, width - 6.4) - 4);
        const wisp = {
          x, y: edgeY(x) - random(1, 5),
          vx: random(-92, 64), vy: random(-265, -165),
          age: 0, life: random(0.45, 0.8),
          width: random(5.4, 9), shade: Math.floor(random(0, 4)), phase: random(0, 2 * Math.PI),
        };
        wisp.sinPhase = Math.sin(wisp.phase);
        wisp.cosPhase = Math.cos(wisp.phase);
        wisps.push(wisp);
      }
    }
    return beamOpen || beamOpacity > 0 || wisps.length > 0;
  }

  function positionX(wisp, time) {
    const drift = 6.2 * (wisp.sinPhase + 9 * time * wisp.cosPhase - Math.sin(wisp.phase + 9 * time));
    return wisp.x + time * wisp.vx + drift;
  }

  function paintWisps() {
    if (!wisps.length) return;
    context.save();
    context.lineCap = "round";
    for (const wisp of wisps) {
      const count = Math.min(maxSegments, Math.ceil(wisp.age / sampleInterval));
      const opacity = 1 - wisp.age / wisp.life;
      const ramp = Math.min(1, wisp.age / sampleInterval);
      let headX = positionX(wisp, wisp.age);
      let headY = wisp.y + wisp.age * wisp.vy;
      for (let step = 0; step < count; step++) {
        const tailTime = Math.max(0, wisp.age - (step + 1) * sampleInterval);
        const tailX = positionX(wisp, tailTime);
        const tailY = wisp.y + tailTime * wisp.vy;
        const alongTrail = step / count;
        context.globalAlpha = opacity * (1 - alongTrail) * ramp;
        const shade = Math.min(blues.length - 1, wisp.shade + Math.floor(step / 3));
        context.strokeStyle = blues[shade];
        context.lineWidth = wisp.width * (1 - 0.6 * alongTrail);
        context.beginPath();
        context.moveTo(headX, headY);
        context.lineTo(tailX, tailY);
        context.stroke();
        headX = tailX;
        headY = tailY;
      }
    }
    context.restore();
  }

  return { paintBeam, paintSeam, update, paintWisps };
}
