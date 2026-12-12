/**
 * Ett delt WebGL1-kvad. Fragmentet er GLSL ES 1.00.
 * highp brukes når kortet har det, ellers mediump.
 * Tapt kontekst meldes opp. Den gjenopprettes ikke her.
 */

const VERTEX = `
  attribute vec2 aPos;
  void main() {
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

const NAMES = [
  "uTime", "uRes", "uPeriod", "uCloud", "uPrecip", "uLevel",
  "uTemp", "uFog", "uThunder", "uMotion", "uHasSun", "uAzimuth", "uElevation",
  "uWindX", "uWindBoost", "uGust", "uMm", "uHaze",
  "uHasMoon", "uMoonAz", "uMoonEl", "uMoonIllum", "uMoonLimb", "uMoonNorth",
  "uSnow", "uFrost", "uFlakes", "uRim", "uRadius", "uDpr", "uGlass", "uShower",
];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || "shader";
    gl.deleteShader(shader);
    const error = new Error(log);
    error.shader = true;
    throw error;
  }
  return shader;
}

function link(gl, vertex, fragment) {
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || "program";
    gl.deleteProgram(program);
    throw new Error(log);
  }
  return program;
}

function precisionLine(gl, prefer) {
  if (prefer === "mediump") return "precision mediump float;";
  const fmt = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  if (fmt && fmt.precision > 0) return "precision highp float;";
  return "precision mediump float;";
}

export function createQuadRenderer(fragmentSource, onLost) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    // true, og shaderen premultipliserer. false + rett alfa gir rgb > a.
    // Det er udefinert i en D3D-kompositor og blir en hvit kant.
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    failIfMajorPerformanceCaveat: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const onContextLost = (event) => {
    event.preventDefault();
    onLost?.();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  let precision = "highp";
  let line = precisionLine(gl, "highp");
  let program;
  try {
    program = link(
      gl,
      compile(gl, gl.VERTEX_SHADER, VERTEX),
      compile(gl, gl.FRAGMENT_SHADER, `${line}\n${fragmentSource}`),
    );
  } catch (error) {
    if (!error.shader || line.startsWith("precision mediump")) throw error;
    precision = "mediump";
    line = "precision mediump float;";
    program = link(
      gl,
      compile(gl, gl.VERTEX_SHADER, VERTEX),
      compile(gl, gl.FRAGMENT_SHADER, `${line}\n${fragmentSource}`),
    );
  }
  if (!line.includes("highp")) precision = "mediump";

  const loc = {};
  for (const name of NAMES) loc[name] = gl.getUniformLocation(program, name);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.useProgram(program);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  return {
    canvas,
    gl,
    precision,
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
    },
    draw(values) {
      gl.useProgram(program);
      gl.disable(gl.BLEND);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(loc.uTime, values.uTime);
      gl.uniform2f(loc.uRes, values.uRes[0], values.uRes[1]);
      gl.uniform1f(loc.uPeriod, values.uPeriod);
      gl.uniform1f(loc.uCloud, values.uCloud);
      gl.uniform1f(loc.uPrecip, values.uPrecip);
      gl.uniform1f(loc.uLevel, values.uLevel);
      gl.uniform1f(loc.uTemp, values.uTemp);
      gl.uniform1f(loc.uFog, values.uFog);
      gl.uniform1f(loc.uThunder, values.uThunder);
      gl.uniform1f(loc.uMotion, values.uMotion);
      gl.uniform1f(loc.uHasSun, values.uHasSun);
      gl.uniform1f(loc.uAzimuth, values.uAzimuth);
      gl.uniform1f(loc.uElevation, values.uElevation);
      gl.uniform1f(loc.uWindX, values.uWindX);
      gl.uniform1f(loc.uWindBoost, values.uWindBoost);
      gl.uniform1f(loc.uGust, values.uGust);
      gl.uniform1f(loc.uMm, values.uMm);
      gl.uniform1f(loc.uHaze, values.uHaze);
      gl.uniform1f(loc.uHasMoon, values.uHasMoon);
      gl.uniform1f(loc.uMoonAz, values.uMoonAz);
      gl.uniform1f(loc.uMoonEl, values.uMoonEl);
      gl.uniform1f(loc.uMoonIllum, values.uMoonIllum);
      gl.uniform1f(loc.uMoonLimb, values.uMoonLimb);
      gl.uniform1f(loc.uMoonNorth, values.uMoonNorth);
      gl.uniform1f(loc.uSnow, values.uSnow);
      gl.uniform1f(loc.uFrost, values.uFrost);
      gl.uniform1f(loc.uFlakes, values.uFlakes);
      gl.uniform1f(loc.uRim, values.uRim);
      const radius = values.uRadius;
      gl.uniform4f(loc.uRadius, radius[0], radius[1], radius[2], radius[3]);
      gl.uniform1f(loc.uDpr, values.uDpr);
      gl.uniform1f(loc.uGlass, values.uGlass);
      gl.uniform1f(loc.uShower, values.uShower);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
