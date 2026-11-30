function createPackShadow(canvas, silhouette, { width, height }) {
  const shadow = canvas.getContext("2d");
  if (!shadow) return;

  canvas.width = Math.round(width * 1.64);
  canvas.height = Math.round(height * 0.4);
  const floorCenterX = canvas.width / 2;
  const floorCenterY = height * 0.23;
  const floorPerspective = 0.2;

  // Fixed samples across the face of an area light keep the penumbra stable as the pack moves.
  const sampleCount = 24;
  const lightSamples = Array.from({ length: sampleCount }, (_, index) => {
    const radius = Math.sqrt((index + 0.5) / sampleCount);
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    return [
      0.075 + 0.13 * radius * Math.cos(angle),
      -0.48 + 0.37 * radius * Math.sin(angle),
    ];
  });

  let lastPose;

  function paint([floatX, floatY, floatZ, m11, m12, m13, m21, m22, m23, projectionScale]) {
    const lift = -floatY * projectionScale;
    const groundX = floorCenterX + floatX * projectionScale;
    const groundY = floorCenterY + floatZ * projectionScale * floorPerspective;
    const distanceToFloor = height / 2 + 28 + lift;

    shadow.resetTransform();
    shadow.clearRect(0, 0, canvas.width, canvas.height);

    // Project the foil path along each light ray onto the horizontal floor.
    shadow.globalCompositeOperation = "lighter";
    shadow.globalAlpha = 0.19 / sampleCount;
    shadow.fillStyle = "#252130";
    for (const [lightX, lightZ] of lightSamples) {
      const a = m11 - lightX * m12;
      const b = (m13 - lightZ * m12) * floorPerspective;
      const c = m21 - lightX * m22;
      const d = (m23 - lightZ * m22) * floorPerspective;
      const x = groundX + lightX * distanceToFloor - (a * width + c * height) / 2;
      const y = groundY + lightZ * distanceToFloor * floorPerspective - (b * width + d * height) / 2;
      shadow.setTransform(a, b, c, d, x, y);
      shadow.fill(silhouette);
    }

    // Light from the rest of the studio leaves a faint, wider shadow directly below the pack.
    shadow.globalCompositeOperation = "source-over";
    shadow.globalAlpha = 1;
    const ambientRadius = width * 0.44 + lift;
    shadow.setTransform(1, 0, 0, 0.13, groundX, groundY - 14);
    const ambientFalloff = shadow.createRadialGradient(0, 0, 0, 0, 0, ambientRadius);
    ambientFalloff.addColorStop(0, "#24212f1e");
    ambientFalloff.addColorStop(0.58, "#24212f0f");
    ambientFalloff.addColorStop(1, "#24212f00");
    shadow.fillStyle = ambientFalloff;
    shadow.fillRect(-ambientRadius, -ambientRadius, ambientRadius * 2, ambientRadius * 2);
  }

  canvas.addEventListener("contextrestored", () => {
    if (lastPose) paint(lastPose);
  });

  return function draw(float, orientation, projectionScale) {
    const { m11, m12, m13, m21, m22, m23 } = orientation;
    const pose = [float.m41, float.m42, float.m43, m11, m12, m13, m21, m22, m23, projectionScale];
    if (lastPose && pose.every((value, index) => value === lastPose[index])) return;
    paint(pose);
    lastPose = pose;
  };
}
