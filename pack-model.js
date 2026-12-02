import {
  Box3,
  Color,
  DirectionalLight,
  GLTFLoader,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from "./vendor/three-gltf.js";

const emblem = document.querySelector(".pack__emblem");
const canvas = emblem.querySelector("canvas");
const pack = emblem.closest(".pack");

function createStudioReflections(renderer) {
  const studio = new Scene();
  studio.background = new Color(0x0c1426);

  // Long softboxes create recognizable reflections across the lacquer.
  const panels = [
    { position: [-0.58, 0.12, 4.4], size: [0.46, 3.6], roll: -0.52, tint: 0xcbe4ff, intensity: 2.128 },
    { position: [0.44, 0.24, 4.4], size: [0.2, 3.2], roll: -0.52, tint: 0xcce7ff, intensity: 1.512 },
    { position: [-3.5, 1.3, 2.15], size: [0.7, 3.5], roll: -0.18, tint: 0xd5edff, intensity: 5.8 },
    { position: [3.2, 0.75, 2], size: [0.55, 3.5], roll: 0.23, tint: 0x95c7ff, intensity: 5.4 },
    { position: [0, 3.7, 0.65], size: [3.5, 1.3], roll: 0, tint: 0xdeedff, intensity: 1.6 },
  ];

  for (const { position, size, roll, tint, intensity } of panels) {
    const light = new Mesh(
      new PlaneGeometry(...size),
      new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(intensity), toneMapped: false }),
    );
    light.position.set(...position);
    light.lookAt(0, 0, 0);
    light.rotateZ(roll);
    studio.add(light);
  }

  const generator = new PMREMGenerator(renderer);
  const reflections = generator.fromScene(studio, 0.01, 0.1, 20);
  generator.dispose();
  for (const light of studio.children) {
    light.geometry.dispose();
    light.material.dispose();
  }
  return reflections;
}

async function showEmblem() {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) return;

  const { scene: logo } = await new GLTFLoader().loadAsync(
    new URL("./assets/logo_bb_3d_lowpoly.glb", import.meta.url).href,
  );

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = NeutralToneMapping;

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  const fieldOfView = Math.tan(Math.PI * camera.fov / 360);
  let reflections;

  function refreshReflections() {
    reflections?.dispose();
    reflections = createStudioReflections(renderer);
    scene.environment = reflections.texture;
  }

  refreshReflections();

  const bounds = new Box3().setFromObject(logo);
  const size = bounds.getSize(new Vector3());
  logo.traverse((object) => {
    if (!object.isMesh) return;
    const original = object.material;
    object.material = new MeshPhysicalMaterial({
      color: 0xe3f0ff,
      metalness: original.metalness,
      roughness: 0.23,
      ior: 1.62,
      clearcoat: 0.7,
      clearcoatRoughness: 0.15,
      iridescence: 0.24,
      iridescenceIOR: 1.35,
      iridescenceThicknessMinimum: 165,
      iridescenceThicknessMaximum: 310,
    });
    original.dispose();
  });
  logo.position.sub(bounds.getCenter(new Vector3()));
  const pivot = new Group();
  pivot.add(logo);
  scene.add(pivot, new HemisphereLight(0xffffff, 0xb8cae0, 1.65));

  const key = new DirectionalLight(0xf3faff, 1.7);
  const fill = new DirectionalLight(0x8bd8ff, 0.35);
  const rim = new DirectionalLight(0xc6dcff, 1.8);
  key.position.set(-3, 5, 5);
  fill.position.set(4, -2, 3);
  rim.position.set(3, 2, -4);
  scene.add(key, fill, rim);

  let lastPitch;
  let lastYaw;
  let viewport;
  let finishFirstFrame;
  const firstFrame = new Promise(resolve => { finishFirstFrame = resolve; });

  function render(force = false) {
    if (context.isContextLost()) {
      finishFirstFrame();
      return;
    }
    const { x: pitch, y: yaw } = pivot.rotation;
    if (!force && pitch === lastPitch && yaw === lastYaw) return;
    renderer.render(scene, camera);
    if (!emblem.hasAttribute("data-rendered")) {
      emblem.setAttribute("data-rendered", "");
      finishFirstFrame();
    }
    lastPitch = pitch;
    lastYaw = yaw;
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (viewport?.width === width && viewport.height === height && viewport.ratio === ratio) return;

    const aspect = width / height;
    const halfHeight = Math.max(size.y * 1.28, size.x * 1.16 / aspect) * 0.5;
    camera.aspect = aspect;
    camera.position.z = halfHeight / fieldOfView + size.z / 2;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    render(true);
    viewport = { width, height, ratio };
  }

  function pose(x, y, idleX = 0, idleY = 0) {
    const degrees = Math.PI / 180;
    // Three.js uses Y up, while the wrapper's CSS transform uses Y down.
    pivot.rotation.set(-(x * 1.25 + idleX * 0.45) * degrees, (y * 1.45 + idleY * 0.45) * degrees, 0);
  }

  canvas.addEventListener("webglcontextlost", () => {
    delete emblem.dataset.rendered;
    finishFirstFrame();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    refreshReflections();
    viewport = undefined;
    resize();
  });
  pack.addEventListener("pack-tilt", ({ detail }) => {
    pose(detail.x, detail.y, detail.idleX, detail.idleY);
    render();
  });
  pose(
    parseFloat(pack.style.getPropertyValue("--tilt-x")) || 0,
    parseFloat(pack.style.getPropertyValue("--tilt-y")) || 0,
  );
  resize();
  new ResizeObserver(resize).observe(emblem);
  return firstFrame;
}

export const emblemReady = showEmblem().catch((error) => {
  console.warn("Não foi possível exibir o logo em 3D.", error);
});
