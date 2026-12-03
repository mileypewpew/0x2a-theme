/**
 * Midlertidig kloss-landskap og nedbør som punkter.
 * Y peker opp. Partiklene trekkes nedover i Y, så de faller mot bakken i bildet.
 * Solretning brukes bare når både asimut og elevasjon er endelige tall.
 * Klienten regner ikke ut sola.
 */

const RAIN_COUNT = 520;
const SNOW_COUNT = 280;

const RAIN_VERT = `
  attribute float aSeed;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uSize;
  uniform float uSlant;
  void main() {
    vec3 p = position;
    float span = 8.0;
    float travel = uTime * uSpeed * (0.7 + aSeed * 0.6);
    float fall = mod(p.y - travel + aSeed * span, span);
    p.y = fall;
    p.x += uSlant * (span - fall);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * 420.0 / max(1.0, -mv.z), 1.0, 7.0);
  }
`;

const POINT_FRAG = `
  uniform vec3 uColor;
  uniform float uAlpha;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(uColor, uAlpha);
  }
`;

function points(THREE, count, color, size, slant) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.35) * 16;
    positions[i * 3 + 1] = Math.random() * 8;
    positions[i * 3 + 2] = (Math.random() - 0.55) * 16;
    seeds[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 1 },
      uSize: { value: size },
      uSlant: { value: slant },
      uColor: { value: new THREE.Color(color) },
      uAlpha: { value: 0.85 },
    },
    vertexShader: RAIN_VERT,
    fragmentShader: POINT_FRAG,
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, geometry, material };
}

function block(THREE, w, h, d, color, x, y, z, name) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color }),
  );
  mesh.position.set(x, y, z);
  mesh.name = name;
  return mesh;
}

export function createRig(THREE) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.15, 80);
  camera.position.set(0.15, 1.85, 8.6);
  camera.lookAt(0.9, 1.05, -5);

  const ambient = new THREE.AmbientLight(0xe7eef8, 0.5);
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.15);
  const dayFog = new THREE.Fog(0xd5dbe6, 6, 18);
  const nightFog = new THREE.Fog(0x1c2433, 5, 16);
  sun.position.set(6, 8, 4);
  scene.add(ambient, sun);

  scene.add(block(THREE, 30, 0.45, 26, 0x6c7864, 0, -0.22, -3, "ground"));
  scene.add(block(THREE, 18, 0.06, 11, 0x6d8ca6, -1.4, 0.04, -4.2, "water"));
  scene.add(block(THREE, 5.2, 3.4, 2.6, 0x8e97a8, -7.2, 1.7, -11.5, "ridge-a"));
  scene.add(block(THREE, 3.6, 5.1, 2.8, 0xa0a8b8, -2.4, 2.55, -13, "ridge-b"));
  scene.add(block(THREE, 6.4, 2.8, 3.2, 0x7d8794, 3.2, 1.4, -12.2, "ridge-c"));
  scene.add(block(THREE, 1.7, 1.2, 1.35, 0xe6d8c4, 2.15, 0.6, 2.4, "house"));
  scene.add(block(THREE, 1.95, 0.42, 1.55, 0x5e4638, 2.15, 1.32, 2.4, "roof"));
  scene.add(block(THREE, 1.15, 0.85, 0.95, 0x8d654e, 3.45, 0.42, 3.05, "shed"));

  const hookWindow = new THREE.Group();
  hookWindow.name = "hook-window";
  hookWindow.position.set(2.15, 0.72, 3.1);
  const hookSensor = new THREE.Group();
  hookSensor.name = "hook-sensor";
  hookSensor.position.set(3.45, 0.95, 3.55);
  scene.add(hookWindow, hookSensor);

  const rain = points(THREE, RAIN_COUNT, 0x243e78, 3.1, 0.22);
  const snow = points(THREE, SNOW_COUNT, 0xf4f7ff, 4.4, 0.05);
  rain.mesh.name = "rain";
  snow.mesh.name = "snow";
  scene.add(rain.mesh, snow.mesh);

  return {
    scene,
    camera,
    ambient,
    sun,
    dayFog,
    nightFog,
    rain,
    snow,
    dispose() {
      scene.traverse((obj) => {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      });
    },
  };
}

export function updateRig(rig, { time, precip, level, sun, night, fog }) {
  const rainOn = precip === "rain" || precip === "sleet";
  const snowOn = precip === "snow" || precip === "sleet";
  rig.rain.mesh.visible = rainOn;
  rig.snow.mesh.visible = snowOn;
  rig.rain.material.uniforms.uTime.value = time;
  rig.snow.material.uniforms.uTime.value = time;
  rig.rain.material.uniforms.uSpeed.value = 1.5 + level * 1.5;
  rig.snow.material.uniforms.uSpeed.value = 0.28 + level * 0.12;

  const useSun = sun && Number.isFinite(sun.azimuth) && Number.isFinite(sun.elevation);
  if (useSun) {
    const az = (sun.azimuth * Math.PI) / 180;
    const el = (sun.elevation * Math.PI) / 180;
    const x = Math.sin(az) * Math.cos(el);
    const y = Math.sin(el);
    const z = Math.cos(az) * Math.cos(el);
    rig.sun.position.set(x * 14, y * 14, z * 14);
    const above = Math.max(0, y);
    rig.sun.intensity = 0.2 + above * 1.35;
    rig.sun.color.setHex(el < 0.2 ? 0xffb08a : 0xfff3dc);
  } else {
    rig.sun.position.set(6, 8, 4);
    rig.sun.intensity = night ? 0.28 : 1.15;
    rig.sun.color.setHex(0xfff2dd);
  }
  rig.ambient.intensity = night ? 0.2 : 0.48;
  rig.scene.fog = fog ? (night ? rig.nightFog : rig.dayFog) : null;
}
