import {
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  GLTFLoader,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
} from "./vendor/three-gltf.js";

const portraitSize = 384;
let studioReady;

function createReflections(renderer) {
  const studio = new Scene();
  studio.background = new Color(0x192139);
  const panels = [
    { position: [-3.6, 0.4, 3.8], size: [1.25, 4.9], roll: -0.53, color: 0xfff5e5, intensity: 4.6 },
    { position: [-1.8, 2.35, 4.1], size: [0.72, 2.9], roll: -0.38, color: 0xffffff, intensity: 2.9 },
    { position: [3.2, -1.4, 2.9], size: [1.1, 3.4], roll: 0.44, color: 0xc4e0ff, intensity: 3.1 },
  ];
  for (const { position, size, roll, color, intensity } of panels) {
    const panel = new Mesh(
      new PlaneGeometry(...size),
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity), toneMapped: false }),
    );
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    panel.rotateZ(roll);
    studio.add(panel);
  }
  const generator = new PMREMGenerator(renderer);
  const environment = generator.fromScene(studio, 0.045, 0.1, 12, { size: 128 });
  generator.dispose();
  for (const panel of studio.children) {
    panel.geometry.dispose();
    panel.material.dispose();
  }
  return environment;
}

function applyFaceProjection(geometry) {
  const positions = geometry.getAttribute("position");
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const spanX = max.x - min.x;
  const spanY = max.y - min.y;
  const faceDepth = max.z - 0.0001;
  const coordinates = [];
  const front = new Uint8Array(positions.count);
  for (let index = 0; index < positions.count; index++) {
    coordinates.push(
      (positions.getX(index) - min.x) / spanX,
      (positions.getY(index) - min.y) / spanY,
    );
    front[index] = positions.getZ(index) >= faceDepth;
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(coordinates, 2));

  // Only triangles on the flat face receive the image. The bevel and edge stay metallic.
  const original = geometry.getIndex().array;
  const metal = [];
  const face = [];
  for (let index = 0; index < original.length; index += 3) {
    const a = original[index];
    const b = original[index + 1];
    const c = original[index + 2];
    const group = front[a] && front[b] && front[c] ? face : metal;
    group.push(a, b, c);
  }
  geometry.setIndex([...metal, ...face]);
  geometry.clearGroups();
  geometry.addGroup(0, metal.length, 0);
  geometry.addGroup(metal.length, face.length, 1);
}

async function createStudio() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) return null;

  const { scene: model } = await new GLTFLoader().loadAsync(new URL("./assets/moeda-serrilhada.glb", import.meta.url).href);
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setSize(portraitSize, portraitSize, false);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = NeutralToneMapping;

  const metal = new MeshPhysicalMaterial({
    roughness: 0.43, metalness: 0.52, clearcoat: 0.46, clearcoatRoughness: 0.22,
  });
  const face = new MeshPhysicalMaterial({
    roughness: 0.56, metalness: 0.07, clearcoat: 0.66, clearcoatRoughness: 0.19,
  });
  model.traverse((object) => {
    if (!object.isMesh) return;
    applyFaceProjection(object.geometry);
    object.material.dispose();
    object.material = [metal, face];
  });
  const scene = new Scene();
  const reflections = createReflections(renderer);
  scene.environment = reflections.texture;
  const camera = new PerspectiveCamera(29, 1, 0.1, 15);
  camera.position.z = 4.55;
  const key = new DirectionalLight(0xfff5e9, 1.65);
  key.position.set(-3, 5, 5);
  const rim = new DirectionalLight(0xc3e1ff, 1.7);
  rim.position.set(4, 2, -3);
  const fill = new DirectionalLight(0xdceaff, 0.55);
  fill.position.set(4, -3, 4);
  scene.add(model, new HemisphereLight(0xf1f6ff, 0x546287, 1.15), key, rim, fill);

  return { canvas, context, renderer, scene, camera, model, metal, face };
}

function makeFaceTexture(icon, tint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  const enamel = context.createLinearGradient(0, 0, 256, 256);
  enamel.addColorStop(0, tint.clone().lerp(new Color(0xf4e9d9), 0.31).getStyle());
  enamel.addColorStop(1, tint.clone().multiplyScalar(0.78).getStyle());
  context.fillStyle = enamel;
  context.fillRect(0, 0, 256, 256);
  context.drawImage(icon, 16, 16, 224, 224);
  context.strokeStyle = "#fff4d980";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(128, 128, 120, 0, Math.PI * 2);
  context.stroke();

  const texture = new Texture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export async function createScratchCoin(icon, color) {
  const studio = await (studioReady ??= createStudio());
  if (!studio) return null;

  const { canvas, context, renderer, scene, camera, model, metal, face } = studio;
  const tint = new Color(color).lerp(new Color(0x89818a), 0.24).multiplyScalar(0.82);
  const texture = makeFaceTexture(icon, tint);

  return function renderCoin(pitch, yaw, roll) {
    if (context.isContextLost()) return null;
    if (face.map !== texture) {
      if (!face.map) face.needsUpdate = true;
      face.map = texture;
      metal.color.copy(tint);
    }
    model.rotation.set(0.19 + pitch, -0.46 + yaw, -0.17 + roll);
    renderer.render(scene, camera);
    return canvas;
  };
}
