function scratchRandom(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

function fillScratchGrain({ width, height, data }) {
  const random = scratchRandom(93719);
  let above = new Float32Array(width);
  let current = new Float32Array(width);
  let below = new Float32Array(width);
  function fillRow(row) {
    for (let x = 0; x < width; x++) row[x] = random();
  }
  if (height > 2 && width > 2) {
    fillRow(above);
    fillRow(current);
  }
  for (let y = 1; y < height - 1; y++) {
    fillRow(below);
    for (let x = 1; x < width - 1; x++) {
      const slope = (current[x - 1] - current[x + 1]) * 0.56
        + (above[x] - below[x]) * 0.76;
      const highlight = slope > 0;
      const offset = (y * width + x) * 4;
      data[offset] = highlight ? 203 : 3;
      data[offset + 1] = highlight ? 223 : 15;
      data[offset + 2] = highlight ? 255 : 55;
      data[offset + 3] = Math.min(108, 10 + Math.abs(slope) * 93 + current[x] * 20);
    }
    const spare = above;
    above = current;
    current = below;
    below = spare;
  }
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.addEventListener("message", ({ data: { width, height } }) => {
    const pixels = new ImageData(width, height);
    fillScratchGrain(pixels);
    self.postMessage(pixels, [pixels.data.buffer]);
  });
}
