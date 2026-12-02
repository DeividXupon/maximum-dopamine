function createScratchCards(stage, reducedMotion, rewards, celebrate) {
  const gallery = stage.querySelector(".scratch-cards");
  const guidance = stage.querySelector(".scratch-guidance");
  const restartButton = gallery.querySelector(".scratch-cards__restart");
  restartButton.addEventListener("click", () => window.location.reload());
  const awardedIndex = rewards.findIndex(reward => reward.selected === true);
  const cardRatio = 1.43;
  const minTextureWidth = 336;
  const grainTextures = new Map();
  const pendingGrains = new Set();
  const flightDuration = 1.94;
  const glitterInterval = 1000 / 30;
  const ringSlots = [2, 1, 3, 0];
  const palette = [
    ["#14337e", "#466cc8"], ["#2149aa", "#5984d5"], ["#193d93", "#4f75cf"], ["#15327e", "#4b71bd"],
  ];
  const displayPatterns = ["dots", "rays", "ripples", "grid"];
  for (let index = displayPatterns.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [displayPatterns[index], displayPatterns[swap]] = [displayPatterns[swap], displayPatterns[index]];
  }
  const glitterColors = ["#305ad7", "#4e83ff", "#75a9ff", "#a5ceff", "#d8efff"];
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  let layout;
  let origin;
  let settled = false;
  let selectedCard = null;
  let selectionLocked = false;
  let choiceRevealed = false;
  let resultsDismissed = false;
  let openedAt = 0;
  let flightFrame = 0;
  let cardFrame = 0;
  let cardTime = 0;
  let glitterTime = 0;
  let grainWorker;

  function makeGrain(width, height, pixels) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    if (!pixels) {
      pixels = context.createImageData(width, height);
      fillScratchGrain(pixels);
    }
    context.putImageData(pixels, 0, 0);
    return canvas;
  }

  function makeFlakes(seed) {
    const random = scratchRandom(seed);
    return Array.from({ length: 620 }, () => {
      const x = random();
      const y = random();
      const size = 0.65 + random() ** 2.8 * 3.5;
      const phase = random() * Math.PI * 2;
      const tone = Math.floor(random() * 4);
      const angle = (random() - 0.5) * Math.PI;
      return {
        x, y, size, phase, tone,
        angleX: Math.cos(angle), angleY: Math.sin(angle),
        strength: 0.56 + random() * 0.44,
      };
    });
  }

  const cards = rewards.map((reward, index) => {
    const [blue, foil] = palette[index % palette.length];
    const element = document.createElement("button");
    const label = `Raspadinha ${index + 1} de ${rewards.length}`;
    element.type = "button";
    element.className = "scratch-card";
    element.setAttribute("aria-label", label);
    element.setAttribute("aria-pressed", "false");
    element.style.setProperty("--card-blue", blue);
    element.style.setProperty("--foil-blue", foil);
    element.style.setProperty("--scratch-float-delay", `${index * -1.27}s`);
    element.innerHTML = `
      <span class="scratch-card__shadow" aria-hidden="true"></span>
      <span class="scratch-card__perspective">
        <span class="scratch-card__body">
          <span class="scratch-card__face">
            <span class="scratch-card__stamp" aria-hidden="true"></span>
            <canvas class="scratch-card__grain" aria-hidden="true"></canvas>
            <span class="scratch-card__print">
              <img src="assets/brasil-bitcoin-branca.svg?v=complete-logo" width="292" height="56" alt="Brasil Bitcoin" draggable="false">
              <span class="scratch-card__caption">
                <span>Cripto grátis</span>
                <strong>Raspadinha</strong>
              </span>
            </span>
            <span class="scratch-card__scratch-area" aria-hidden="true">
              <canvas class="scratch-card__marks" width="672" height="960"></canvas>
              <canvas class="scratch-card__debris" width="672" height="960"></canvas>
              <span class="scratch-card__corner"></span>
              <span class="scratch-card__corner" data-x="end"></span>
              <span class="scratch-card__corner" data-y="end"></span>
              <span class="scratch-card__corner" data-x="end" data-y="end"></span>
            </span>
          </span>
        </span>
      </span>
    `;
    gallery.insertBefore(element, restartButton);
    const body = element.querySelector(".scratch-card__body");
    const face = element.querySelector(".scratch-card__face");
    const canvas = element.querySelector(".scratch-card__grain");
    const context = canvas.getContext("2d");
    const card = {
      element, body, face, canvas, context, grain: null, flakes: makeFlakes(3217 + index * 1879),
      glitterPose: {}, glitterTransform: null, glitterMatrix: null,
      x: 0, y: 0, lift: 0, targetX: 0, targetY: 0, targetLift: 0,
      pointerInside: false, scratching: false, coinMotionAt: null, revealed: false,
    };
    canvas.addEventListener("contextrestored", () => {
      const lastMotion = card.glitterPose.motion;
      card.glitterPose = {};
      if (!card.revealed && card.grain) paintGlitter(card, lastMotion);
    });
    const area = element.querySelector(".scratch-card__scratch-area");
    const marks = area.querySelector(".scratch-card__marks");
    const pattern = displayPatterns[index % displayPatterns.length];
    const result = createScratchResult(reward, marks, pattern, (height) => {
      cards.find(option => option.result === result)?.scratch.refreshArtwork(height);
    });
    card.result = result;
    card.resultContext = marks.getContext("2d");
    card.scratch = createScratchSurface(area, () => settled && selectedCard === card, reducedMotion, {
      getArtwork: () => card.result.artwork,
      onScratchChange(scratching) {
        card.scratching = scratching;
        element.toggleAttribute("data-scratching", scratching);
        if (scratching) {
          element.setAttribute("data-scratch-started", "");
          for (const animation of layoutTransitions(element)) animation.finish();
          card.cueReturn?.finish();
          card.cueReturn = null;
          card.targetX = card.x;
          card.targetY = card.y;
          card.targetLift = card.lift;
        } else if (!element.matches(":hover")) {
          card.pointerInside = false;
          card.targetX = 0;
          card.targetY = 0;
          card.targetLift = Number(element.matches(":focus-visible"));
          scheduleHover(card);
        }
      },
      onStrokeStart() {
        card.coinMotionAt ??= performance.now();
        lockSelection(card);
      },
      onRevealStart() {
        card.coinMotionAt ??= performance.now();
      },
      onRevealComplete() {
        card.revealed = true;
        card.grain = null;
        card.flakes.length = 0;
        element.setAttribute("aria-label", `${label}. ${card.result.label}`);
        if (card === selectedCard) showResults(card);
      },
    });

    element.addEventListener("pointermove", (event) => {
      if (!settled || card.scratching || event.pointerType === "touch") return;
      const bounds = element.getBoundingClientRect();
      card.pointerInside = true;
      card.targetX = clamp((event.clientX - bounds.left) / bounds.width * 2 - 1, -1, 1);
      card.targetY = clamp((event.clientY - bounds.top) / bounds.height * 2 - 1, -1, 1);
      card.targetLift = 1;
      scheduleHover(card);
    });
    element.addEventListener("pointerleave", () => {
      card.pointerInside = false;
      if (card.scratching) return;
      card.targetX = 0;
      card.targetY = 0;
      card.targetLift = Number(element.matches(":focus-visible"));
      scheduleHover(card);
    });
    element.addEventListener("focus", () => {
      if (card.scratching) return;
      card.targetLift = Number(card.pointerInside || element.matches(":focus-visible"));
      scheduleHover(card);
    });
    element.addEventListener("blur", () => {
      if (card.scratching) return;
      card.targetLift = Number(card.pointerInside);
      scheduleHover(card);
    });
    element.addEventListener("click", () => {
      if (!settled || selectionLocked || selectedCard === card) return;
      const previous = selectedCard;
      const cueOffsets = !previous && !reducedMotion.matches
        ? cards.map(({ face }) => getComputedStyle(face).translate) : null;
      previous?.scratch.stop();
      selectedCard = card;
      setScratchGuidance("scratch");
      for (const option of cards) option.element.setAttribute("aria-pressed", String(option === selectedCard));
      paintSettledCards();
      paintHoverPose(card);
      if (previous) paintHoverPose(previous);
      cueOffsets?.forEach((offset, index) => {
        if (!offset || offset === "none" || offset === "0px" || offset === "0px 0px") return;
        cards[index].cueReturn = cards[index].face.animate([{ translate: offset }, { translate: "0 0" }],
          { duration: 180, easing: "ease-out", fill: "backwards" });
      });
    });
    return card;
  });

  function lockSelection(card) {
    if (selectionLocked || selectedCard !== card) return;
    selectionLocked = true;
    const awardedCard = cards[awardedIndex];
    if (awardedCard && awardedCard !== card) {
      [card.result, awardedCard.result] = [awardedCard.result, card.result];
      card.scratch.refreshArtwork();
      awardedCard.scratch.refreshArtwork();
    }
    for (const option of cards) {
      if (option === card) continue;
      option.pointerInside = false;
      option.targetX = 0;
      option.targetY = 0;
      option.targetLift = 0;
      option.element.disabled = true;
      scheduleHover(option);
    }
  }

  function layoutTransitions(element) {
    return element.getAnimations().filter(({ playState, transitionProperty }) =>
      playState !== "finished" && (transitionProperty === "transform" || transitionProperty === "--scratch-width"));
  }

  async function showResults(chosenCard) {
    if (chosenCard !== selectedCard || choiceRevealed) return;
    setScratchGuidance();
    packAudio.play("victory");
    choiceRevealed = true;
    chosenCard.element.disabled = true;
    paintSettledCards();
    celebrate();
    window.setTimeout(dismissResults, 1500);

    let transitions = cards.flatMap(({ element }) => layoutTransitions(element));
    const animatedReturn = transitions.length > 0;
    while (transitions.length) {
      await Promise.allSettled(transitions.map(animation => animation.finished));
      transitions = cards.flatMap(({ element }) => layoutTransitions(element));
    }

    if (resultsDismissed) return;
    if (animatedReturn && cards.length > 1) packAudio.play("scratch", 0.085);
    for (const card of cards) {
      if (card !== chosenCard) card.scratch.revealResult();
    }
  }

  function paintGlitter(card, motion) {
    const { context, grain, canvas } = card;
    if (!context || !grain) return;
    const { width: textureWidth, height: textureHeight } = canvas;
    const flakeScale = textureWidth / minTextureWidth;
    const { m13 = 0, m23 = 0, m12 = 0, m41 = 0, m42 = 0, m43 = 0 } = motion ?? {};
    const yaw = -m13;
    const pitch = m23;
    const roll = m12;
    const lightX = 0.48 + card.x * 0.54 - yaw * 0.91 - m41 * 0.004;
    const lightY = 0.38 + card.y * 0.52 + pitch * 0.95 - m42 * 0.004;
    const lightAngle = card.x * 3.5 - card.y * 3 + yaw * 9.5 + pitch * 7.5 + roll * 12 + m43 * 0.044;
    const gain = (0.70 + card.lift * 0.52) * (1 + m43 * 0.024);
    const last = card.glitterPose;
    if (last.x === lightX && last.y === lightY && last.angle === lightAngle && last.gain === gain) return;

    context.clearRect(0, 0, textureWidth, textureHeight);
    context.drawImage(grain, 0, 0);
    let appliedAlpha;
    let appliedColor;
    for (const flake of card.flakes) {
      const orientation = Math.max(0, Math.cos(flake.phase + lightAngle));
      const near = orientation === 0 ? 0 : Math.exp(-4.6 * ((flake.x - lightX) ** 2 + (flake.y - lightY) ** 2));
      const shine = orientation ** 8 * (0.28 + 0.72 * near) * flake.strength;
      const pulse = shine * gain;
      const x = flake.x * textureWidth;
      const y = flake.y * textureHeight;
      const radius = flake.size * (0.80 + pulse * 0.68) * flakeScale;
      const alpha = clamp(0.18 + pulse * 1.46);
      const color = glitterColors[pulse > 0.38 ? 4 : flake.tone];
      if (alpha !== appliedAlpha) {
        context.globalAlpha = alpha;
        appliedAlpha = alpha;
      }
      if (color !== appliedColor) {
        context.fillStyle = color;
        appliedColor = color;
      }
      if (flake.size < 2.25) {
        context.fillRect(x, y, radius, radius * 0.77);
      } else {
        const dx = flake.angleX * radius;
        const dy = flake.angleY * radius;
        if (pulse > 0.54) {
          const haloSize = radius * 2.4;
          const glow = context.createRadialGradient(x, y, 0, x, y, haloSize);
          glow.addColorStop(0, "#72a4ff98");
          glow.addColorStop(1, "#72a4ff00");
          context.fillStyle = glow;
          context.fillRect(x - haloSize, y - haloSize, haloSize * 2, haloSize * 2);
          context.fillStyle = appliedColor;
        }
        context.beginPath();
        context.moveTo(x - dx, y - dy);
        context.lineTo(x - dy * 0.43, y + dx * 0.43);
        context.lineTo(x + dx, y + dy);
        context.lineTo(x + dy * 0.43, y - dx * 0.43);
        context.closePath();
        context.fill();
      }
    }
    context.globalAlpha = 1;
    last.x = lightX;
    last.y = lightY;
    last.angle = lightAngle;
    last.gain = gain;
    last.motion = motion;
  }

  function grainWidth(width) {
    const density = Math.min(window.devicePixelRatio || 1, 2);
    return Math.max(minTextureWidth, Math.ceil(width * density * 1.14 / 32) * 32);
  }

  function warmGrains() {
    if (!window.Worker || selectedCard) return;
    const { width } = layout;
    const sizes = new Set([width, width * 0.88, width * 0.84, selectedWidth()].map(grainWidth));
    for (const size of sizes) {
      if (grainTextures.has(size) || pendingGrains.has(size)) sizes.delete(size);
    }
    if (!sizes.size) return;
    if (!grainWorker) {
      try {
        grainWorker = new Worker("scratch-grain.js?v=grain-worker");
      } catch {
        return;
      }
      grainWorker.onmessage = ({ data: pixels }) => {
        const { width, height } = pixels;
        pendingGrains.delete(width);
        if (!choiceRevealed && !grainTextures.has(width)) grainTextures.set(width, makeGrain(width, height, pixels));
        if (!pendingGrains.size) {
          grainWorker.terminate();
          grainWorker = null;
        }
      };
      grainWorker.onerror = () => {
        pendingGrains.clear();
        grainWorker.terminate();
        grainWorker = null;
      };
    }
    for (const width of sizes) {
      pendingGrains.add(width);
      grainWorker.postMessage({ width, height: Math.ceil(width * cardRatio) });
    }
  }

  function sizeCardTexture(card, width) {
    if (card.revealed) return;
    const pixels = grainWidth(width);
    if (card.canvas.width === pixels && card.grain) return;
    const height = Math.ceil(pixels * cardRatio);
    if (!grainTextures.has(pixels)) grainTextures.set(pixels, makeGrain(pixels, height));
    const motion = card.glitterPose.motion;
    card.grain = grainTextures.get(pixels);
    card.canvas.width = pixels;
    card.canvas.height = height;
    card.glitterPose = {};
    paintGlitter(card, motion);
  }

  function paintHoverPose(card) {
    const { x, y, lift, face, element } = card;
    const hoverMotion = !reducedMotion.matches && card !== selectedCard;
    face.style.transform = hoverMotion
      ? `translate3d(0, ${-9 * lift}px, ${28 * lift}px) rotateX(${-14 * y}deg) rotateY(${17 * x}deg) scale(${1 + lift * 0.035})`
      : "";
    element.style.setProperty("--card-lift", card === selectedCard ? 0 : lift);
    setSettledLayer(card);
  }

  function setSettledLayer(card) {
    const base = card === selectedCard ? 120 : selectedCard ? 30 : 60;
    card.element.style.zIndex = Math.round(base + card.lift * 24);
  }

  function animateCards(time) {
    if (reducedMotion.matches) {
      cardFrame = 0;
      return;
    }
    const elapsed = Math.max(0, time - cardTime);
    let gain;
    cardTime = time;
    const sinceGlitter = time - glitterTime;
    const repaint = sinceGlitter >= glitterInterval;
    if (repaint) {
      for (const card of cards) {
        if (card.revealed) continue;
        const transform = getComputedStyle(card.body).transform;
        if (transform !== card.glitterTransform) {
          card.glitterTransform = transform;
          card.glitterMatrix = new DOMMatrixReadOnly(transform);
        }
      }
    }
    cards.forEach((card, index) => {
      const distance = Math.abs(card.targetX - card.x) + Math.abs(card.targetY - card.y) + Math.abs(card.targetLift - card.lift);
      if (distance) {
        const amount = distance < 0.005 ? 1 : (gain ??= 1 - Math.exp(-elapsed / 59));
        card.x = mix(card.x, card.targetX, amount);
        card.y = mix(card.y, card.targetY, amount);
        card.lift = mix(card.lift, card.targetLift, amount);
        paintHoverPose(card);
      }
      if (repaint) {
        if (!card.revealed) paintGlitter(card, card.glitterMatrix);
        if (card.coinMotionAt !== null) {
          const seconds = Math.max(0, time - card.coinMotionAt) / 1000;
          card.result.animate(seconds, index, card.revealed ? card.resultContext : null);
        }
      }
    });
    if (repaint) glitterTime = time - sinceGlitter % glitterInterval;
    cardFrame = requestAnimationFrame(animateCards);
  }

  function startCardMotion() {
    if (cardFrame || reducedMotion.matches || resultsDismissed) return;
    cardTime = performance.now();
    cardFrame = requestAnimationFrame(animateCards);
  }

  function scheduleHover(card) {
    if (!settled) return;
    if (reducedMotion.matches) {
      card.x = card.targetX;
      card.y = card.targetY;
      card.lift = card.targetLift;
      paintHoverPose(card);
      if (!card.revealed) paintGlitter(card);
    } else {
      startCardMotion();
    }
  }

  function animateDeparture(card, translate, rotate, delay, duration) {
    return card.element.animate([
      { opacity: 1, translate: "0 0", rotate: "0deg", scale: 1, easing: "ease-out" },
      { offset: 0.2, opacity: 1, translate: "0 -12px", rotate: "0deg", scale: 1.035,
        easing: "cubic-bezier(.38,.04,.66,1)" },
      { opacity: 0, translate, rotate, scale: 0.89 },
    ], { delay, duration, fill: "both" });
  }

  async function dismissResults() {
    resultsDismissed = true;
    cancelAnimationFrame(cardFrame);
    cardFrame = 0;
    grainTextures.clear();

    const animations = [];
    if (!reducedMotion.matches) {
      const directions = [["-115vw -26vh", "-18deg"], ["0 -115vh", "-7deg"], ["115vw -26vh", "18deg"]];
      cards.filter(card => card !== selectedCard).forEach((card, index) => {
        animations.push(animateDeparture(card, ...directions[index], index * 35, 350));
      });
      animations.push(animateDeparture(selectedCard, "0 -115vh", "6deg", 0, 420));
      const finishOnReduce = () => {
        if (reducedMotion.matches) animations.forEach(animation => animation.finish());
      };
      reducedMotion.addEventListener("change", finishOnReduce);
      await Promise.allSettled(animations.map(animation => animation.finished));
      reducedMotion.removeEventListener("change", finishOnReduce);
    }

    for (const card of cards) card.element.hidden = true;
    animations.forEach(animation => animation.cancel());
    restartButton.hidden = false;
    restartButton.focus({ preventScroll: true });
  }

  function sizeCards() {
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    const columns = stageWidth < 660 ? 2 : 4;
    const rows = columns === 2 ? 2 : 1;
    const gap = columns === 2 ? 16 : Math.min(24, stageWidth * 0.022);
    const rowGap = (rows - 1) * (gap + 4);
    const edgePadding = 16;
    const guideClearance = guidance.offsetTop + guidance.offsetHeight + 12;
    const availableCardHeight = Math.max(0, (stageHeight - edgePadding - guideClearance - rowGap) / rows);
    const width = Math.min(206, (stageWidth - 48 - (columns - 1) * gap) / columns,
      stageHeight * (columns === 2 ? 0.37 : 0.57) / cardRatio, availableCardHeight / cardRatio);
    const height = width * cardRatio;
    const bottomOffset = (rows * height + rowGap) / 2 + (columns === 2 ? 1 : 3);
    const centerY = clamp(stageHeight * 0.515, guideClearance + bottomOffset, stageHeight - edgePadding - bottomOffset);
    layout = { stageWidth, stageHeight, width, height, columns, gap, centerY, edgePadding, guideClearance };
    gallery.style.setProperty("--scratch-width", `${width}px`);
  }

  function setCardPose(element, { x, y, z = 0, pitch = 0, yaw = 0, roll = 0, scale = 1 }) {
    element.style.transform = `translate3d(${x}px, ${y}px, ${z}px) translate(-50%, -50%) rotateZ(${roll}deg) rotateY(${yaw}deg) rotateX(${pitch}deg) scale(${scale})`;
  }

  function setCardSize(card, width) {
    card.element.style.setProperty("--scratch-width", `${width}px`);
    sizeCardTexture(card, width);
  }

  function selectedWidth() {
    const { width, stageWidth, stageHeight } = layout;
    return Math.min(width * 1.46, stageWidth * 0.59, stageHeight * 0.63 / cardRatio);
  }

  function paintSettledCards() {
    if (!selectedCard) {
      for (const card of cards) setCardSize(card, layout.width);
      paintFlight(flightDuration);
      return;
    }

    const { stageWidth, stageHeight, width, height, columns, edgePadding, guideClearance } = layout;
    const x = stageWidth / 2;
    const frontWidth = selectedWidth();
    if (choiceRevealed) {
      paintResultCards(x, stageHeight * 0.51, frontWidth);
      return;
    }
    const scratchWidth = Math.min(frontWidth, (stageHeight - guideClearance - edgePadding) / cardRatio);
    const halfHeight = scratchWidth * cardRatio / 2;
    const y = clamp(stageHeight * 0.51, guideClearance + halfHeight, stageHeight - edgePadding - halfHeight);

    const sideDistance = Math.min(width * 0.93, stageWidth * 0.265);
    const fan = columns === 2 ? 8 : 12;
    const otherCards = cards.filter(card => card !== selectedCard);
    otherCards.forEach((card, index) => {
      const side = index - 1;
      const backWidth = width * (side ? 0.88 : 0.84);
      setCardSize(card, backWidth);
      setCardPose(card.element, {
        x: x + side * sideDistance,
        y: Math.max(guideClearance + backWidth * cardRatio / 2, y + (side ? height * 0.065 : -height * 0.55)),
        z: side ? -43 : -66,
        yaw: -side * 9,
        roll: side * fan,
      });
      setSettledLayer(card);
    });
    setCardSize(selectedCard, scratchWidth);
    setCardPose(selectedCard.element, { x, y, z: 38 });
    setSettledLayer(selectedCard);
  }

  function paintResultCards(x, y, frontWidth) {
    const { stageWidth, stageHeight, edgePadding } = layout;
    const bottomLimit = stageHeight - edgePadding;
    const availableWidth = stageWidth - 2 * edgePadding;
    const gap = clamp(Math.min(stageWidth, stageHeight) * 0.048, 18, 24);
    const backScale = 0.58;
    const flank = frontWidth * (1 + 2 * backScale) + 2 * gap <= availableWidth;
    const lowerOffset = gap / 2;
    const verticalGaps = flank ? gap + lowerOffset : 2 * gap;
    const cardRows = 1 + (flank ? 1 : 2) * backScale;
    const winnerWidth = Math.max(0, Math.min(frontWidth, availableWidth, (availableWidth - gap) / (2 * backScale),
      (bottomLimit - edgePadding - verticalGaps) / (cardRatio * cardRows)));
    const backWidth = winnerWidth * backScale;
    const backHeight = backWidth * cardRatio;
    const winnerHalfHeight = winnerWidth * cardRatio / 2;
    const belowWinner = flank ? lowerOffset : gap + backHeight;
    const winnerY = clamp(y, edgePadding + backHeight + gap + winnerHalfHeight,
      bottomLimit - winnerHalfHeight - belowWinner);
    const upperY = winnerY - winnerHalfHeight - gap - backHeight / 2;
    const backBottom = winnerY + winnerHalfHeight + belowWinner;
    if (resultsDismissed) return;
    const spread = flank ? (winnerWidth + backWidth) / 2 + gap
      : Math.min(x - edgePadding - backWidth / 2, Math.max(stageWidth * 0.235, (backWidth + gap) / 2));

    const otherCards = cards.filter(card => card !== selectedCard);
    otherCards.forEach((card, index) => {
      const side = index - (otherCards.length - 1) / 2;
      setCardSize(card, backWidth);
      setCardPose(card.element, { x: x + side * spread, y: side ? backBottom - backHeight / 2 : upperY, z: -18 });
      setSettledLayer(card);
    });
    setCardSize(selectedCard, winnerWidth);
    setCardPose(selectedCard.element, { x, y: winnerY, z: 38 });
    setSettledLayer(selectedCard);
  }

  function paintFlight(elapsed) {
    const { stageWidth, stageHeight, width, height, columns, gap, centerY } = layout;
    const orbit = clamp((elapsed - 0.28) / 1.38);
    const turn = 1 - (1 - orbit) ** 1.5;
    const flatten = smooth((elapsed - 0.99) / (flightDuration - 0.99));
    const openingX = origin.x * stageWidth;
    const openingY = origin.y * stageHeight;
    const radiusX = Math.min(stageWidth * 0.33, width * (0.32 + 1.16 * turn));
    const radiusY = height * (0.13 + 0.14 * Math.sin(Math.PI * turn));
    const orbitCenterY = mix(Math.max(height * 0.57 + 18, openingY - height * 0.20), stageHeight * 0.48, turn);

    cards.forEach((card, index) => {
      const { element, lift } = card;
      const launch = clamp((elapsed - index * 0.044) / 0.42);
      const rise = 1 - (1 - launch) ** 2.7;
      const theta = -Math.PI * 0.38 + ringSlots[index] * Math.PI / 2 + turn * 1.85;
      const depth = Math.sin(theta);
      const column = index % columns - (columns - 1) / 2;
      const row = Math.floor(index / columns) - (columns === 4 ? 0 : 0.5);
      const finalX = stageWidth / 2 + column * (width + gap);
      const finalY = centerY + row * (height + gap + 4) + Math.abs(column) * 2;
      const orbitX = mix(openingX + (index - 1.5) * width * 0.044,
        stageWidth / 2 + Math.cos(theta) * radiusX, rise);
      const orbitY = mix(openingY + height * 0.42, orbitCenterY + depth * radiusY, rise)
        - Math.sin(launch * Math.PI) * height * 0.07;
      const x = mix(orbitX, finalX, flatten);
      const y = mix(orbitY, finalY, flatten);
      const z = (1 - flatten) * rise * depth * 111;
      const rx = (1 - flatten) * mix(13, depth * 16, rise);
      const ry = (1 - flatten) * -Math.cos(theta) * (12 + rise * 26);
      const rz = mix(Math.sin(theta + 0.36) * (3 + rise * 10), column * 1.35, flatten);
      const scale = mix(mix(0.76, 0.89 + depth * 0.13, rise), 1, flatten);
      element.style.opacity = smooth(launch * 6);
      if (settled) setSettledLayer(card);
      else element.style.zIndex = Math.round(60 + z * 0.43 + lift * 24);
      setCardPose(element, { x, y, z, pitch: rx, yaw: ry, roll: rz, scale });
    });
  }

  function settle() {
    settled = true;
    gallery.inert = false;
    gallery.dataset.phase = "settled";
    if (!selectedCard) setScratchGuidance("choose");
    paintSettledCards();
    startCardMotion();
  }

  function animateFlight(time) {
    const elapsed = Math.min(flightDuration, (time - openedAt) / 1000);
    if (elapsed >= flightDuration) {
      flightFrame = 0;
      settle();
    } else {
      paintFlight(elapsed);
      flightFrame = requestAnimationFrame(animateFlight);
    }
  }

  new ResizeObserver(() => {
    if (!origin && !window.Worker) return;
    sizeCards();
    if (settled) paintSettledCards();
    else if (origin) for (const card of cards) sizeCardTexture(card, layout.width);
    warmGrains();
  }).observe(stage);

  reducedMotion.addEventListener("change", () => {
    if (!origin || resultsDismissed) return;
    if (reducedMotion.matches) {
      cancelAnimationFrame(flightFrame);
      cancelAnimationFrame(cardFrame);
      cardFrame = 0;
      settle();
      for (const card of cards) scheduleHover(card);
    } else if (settled) {
      for (const card of cards) paintHoverPose(card);
      startCardMotion();
    }
  });

  return function reveal(x, y) {
    if (origin) return;
    sizeCards();
    origin = { x: x / layout.stageWidth, y: y / layout.stageHeight };
    for (const card of cards) sizeCardTexture(card, layout.width);
    warmGrains();
    gallery.hidden = false;
    if (reducedMotion.matches) {
      settle();
    } else {
      paintFlight(0);
      openedAt = performance.now();
      flightFrame = requestAnimationFrame(animateFlight);
    }
  };
}
