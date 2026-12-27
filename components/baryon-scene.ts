/*
 * The baryon scene itself. Loaded on its own, after the page has painted, so three.js never
 * holds up the first view: until then the host shows its CSS placeholder light.
 */
import type { RefObject } from "react";
import * as THREE from "three";

/** Quark colours on film, as sRGB 0..1. Red = Researcher, green = Trader, blue = Saver. */
const COLORS: [number, number, number][] = [
  [1.0, 0.24, 0.42],
  [0.13, 0.77, 0.5],
  [0.24, 0.42, 1.0],
];

/** FNV-1a over the seed string, then a small xorshift stream. Same seed, same baryon. */
function stream(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let s = h >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.42)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

// ---------------------------------------------------------------- shaders

const QUARK_VS = /* glsl */ `
  varying vec3 vN;
  varying vec3 vP;
  void main() {
    vN = normalize(normalMatrix * normal);
    vP = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const QUARK_FS = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uLight;
  varying vec3 vN;
  varying vec3 vP;
  void main() {
    float facing = abs(dot(normalize(vN), vec3(0.0, 0.0, 1.0)));
    float rim = pow(1.0 - facing, 2.4);
    vec3 q = vP * 10.0;
    float plasma = sin(q.x + uTime * 1.9) * sin(q.y * 1.13 - uTime * 1.4) * sin(q.z * 0.92 + uTime * 1.1);
    vec3 hot = mix(uColor * 1.15, vec3(1.0), smoothstep(0.6, 1.0, facing) * 0.6);
    vec3 col = hot * (0.82 + 0.18 * plasma) + uColor * rim * 1.7;
    gl_FragColor = vec4(col * uLight, 1.0);
  }
`;

const GLUON_VS = /* glsl */ `
  attribute float aU;
  attribute float aPair;
  attribute float aSeed;
  uniform vec3 uQ[3];
  uniform vec3 uC[3];
  uniform float uTime;
  uniform float uSize;
  uniform float uOn;
  varying vec3 vColor;
  varying float vBright;
  void main() {
    int p = int(aPair + 0.5);
    vec3 A = uQ[p];
    vec3 B = uQ[p == 2 ? 0 : p + 1];
    vec3 cA = uC[p];
    vec3 cB = uC[p == 2 ? 0 : p + 1];
    vec3 d = B - A;
    vec3 mid = (A + B) * 0.5;
    vec3 ctrl = mid + normalize(mid + vec3(1e-4)) * 0.18;
    float u = aU;
    vec3 P = (1.0 - u) * (1.0 - u) * A + 2.0 * (1.0 - u) * u * ctrl + u * u * B;
    vec3 n1 = normalize(cross(d, vec3(0.0, 1.0, 0.31)));
    vec3 n2 = normalize(cross(d, n1));
    float w = u * 46.0 + uTime * 4.2 + aSeed * 6.2831;
    float r = 0.055 * sin(3.14159 * u) * (0.7 + 0.3 * sin(uTime * 2.3 + aSeed * 9.0));
    P += (n1 * cos(w) + n2 * sin(w)) * r;
    float pulse = pow(0.5 + 0.5 * sin((u * 3.0 - uTime * 0.9 + float(p) * 0.33) * 6.2831), 16.0);
    vBright = (0.7 + pulse * 1.3) * uOn;
    vColor = mix(mix(cA, cB, u), vec3(1.0), pulse * 0.35);
    vec4 mv = modelViewMatrix * vec4(P, 1.0);
    gl_PointSize = uSize * (0.75 + pulse * 0.55) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const SOFT_FS = /* glsl */ `
  varying vec3 vColor;
  varying float vBright;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor * vBright * a, 1.0);
  }
`;

const SEA_VS = /* glsl */ `
  attribute float aSeed;
  uniform vec3 uQ[3];
  uniform vec3 uC[3];
  uniform float uTime;
  uniform float uSize;
  uniform float uOn;
  uniform float uSpread;
  varying vec3 vColor;
  varying float vBright;
  void main() {
    vec3 p = position * uSpread;
    float s = aSeed * 31.0;
    p += 0.07 * vec3(sin(uTime * 0.6 + s), sin(uTime * 0.75 + s * 1.7), cos(uTime * 0.68 + s * 0.6));
    vec3 col = vec3(0.55, 0.6, 0.66) * 0.35;
    float near = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = exp(-dot(p - uQ[i], p - uQ[i]) * 2.6);
      col += uC[i] * k;
      near += k;
    }
    vColor = col;
    float tw = 0.55 + 0.45 * sin(uTime * (0.8 + aSeed * 2.0) + s);
    vBright = (0.22 + near * 1.1) * tw * uOn;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * (0.6 + aSeed * 0.8) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const SHELL_VS = /* glsl */ `
  varying vec3 vN;
  void main() {
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SHELL_FS = /* glsl */ `
  uniform float uOn;
  varying vec3 vN;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vN), vec3(0.0, 0.0, 1.0))), 3.2);
    gl_FragColor = vec4(vec3(0.72, 0.8, 0.9) * rim * 0.55 * uOn, rim * uOn);
  }
`;

export type SceneOptions = {
  seed: string;
  progress?: RefObject<number>;
  focus?: RefObject<number>;
  interactive: boolean;
  background: string;
  shiftX: number;
  shiftY: number;
  scale: number;
  /** Called once when this device cannot keep the scene moving smoothly. */
  onSlow?: () => void;
};

/** Builds the scene into `el` and returns the function that tears it down. */
export function mountBaryon(el: HTMLDivElement, { seed, progress, focus, interactive, background, shiftX, shiftY, scale, onSlow }: SceneOptions): () => void {
    const rnd = stream(seed.toLowerCase());
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Big canvases (a full-screen hero) get fewer pixels per CSS pixel: the light is soft anyway.
    const big = el.clientWidth * el.clientHeight > 700_000;
    const dpr = Math.min(big ? 1.25 : 1.75, window.devicePixelRatio || 1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: dpr < 1.5, alpha: false, powerPreference: "high-performance" });
    } catch {
      return () => {}; // no WebGL: the film frame stays as it is
    }
    // Shader errors are only worth the synchronous GPU round-trips while developing.
    renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(new THREE.Color(background), 1);
    const canvas = renderer.domElement;
    // Hidden until the shaders are ready, then faded in over the placeholder light.
    canvas.style.cssText = "position:relative;width:100%;height:100%;display:block;opacity:0;transition:opacity .9s cubic-bezier(.16,1,.3,1)";
    canvas.setAttribute("aria-hidden", "true");
    el.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    camera.position.set(0, 0, 6.2);
    const root = new THREE.Group();
    const baseRot = new THREE.Euler((rnd() - 0.5) * 0.7, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.5);
    root.rotation.copy(baseRot);
    scene.add(root);

    const qPos = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const qCol = COLORS.map((c) => new THREE.Vector3(...c));
    const pointScale = dpr * 120;

    // --- sea of virtual particles inside the bag
    // phones and small machines get a thinner sea: the bag still reads as full at that size
    const small = Math.min(window.innerWidth, window.innerHeight) < 700 || (navigator.hardwareConcurrency || 8) <= 4;
    const SEA = small ? 1500 : 2800;
    const seaPos = new Float32Array(SEA * 3);
    const seaSeed = new Float32Array(SEA);
    for (let i = 0; i < SEA; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = 1.62 * Math.cbrt(0.08 + rnd() * 0.92);
      const k = Math.sqrt(1 - u * u);
      seaPos.set([r * k * Math.cos(th), r * u, r * k * Math.sin(th)], i * 3);
      seaSeed[i] = rnd();
    }
    const seaGeo = new THREE.BufferGeometry();
    seaGeo.setAttribute("position", new THREE.BufferAttribute(seaPos, 3));
    seaGeo.setAttribute("aSeed", new THREE.BufferAttribute(seaSeed, 1));
    const seaMat = new THREE.ShaderMaterial({
      vertexShader: SEA_VS,
      fragmentShader: SOFT_FS,
      uniforms: { uQ: { value: qPos }, uC: { value: qCol }, uTime: { value: 0 }, uSize: { value: pointScale * 0.13 }, uOn: { value: 1 }, uSpread: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    root.add(new THREE.Points(seaGeo, seaMat));

    // --- the bag's glass edge
    const shellMat = new THREE.ShaderMaterial({
      vertexShader: SHELL_VS,
      fragmentShader: SHELL_FS,
      uniforms: { uOn: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 32), shellMat);
    root.add(shell);

    // --- gluon strings: points along a curve between each pair, flowing in the shader
    const PER = 260;
    const gU = new Float32Array(PER * 3);
    const gPair = new Float32Array(PER * 3);
    const gSeed = new Float32Array(PER * 3);
    for (let p = 0; p < 3; p++) {
      for (let i = 0; i < PER; i++) {
        const j = p * PER + i;
        gU[j] = i / (PER - 1);
        gPair[j] = p;
        gSeed[j] = rnd();
      }
    }
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PER * 9), 3));
    gGeo.setAttribute("aU", new THREE.BufferAttribute(gU, 1));
    gGeo.setAttribute("aPair", new THREE.BufferAttribute(gPair, 1));
    gGeo.setAttribute("aSeed", new THREE.BufferAttribute(gSeed, 1));
    const gMat = new THREE.ShaderMaterial({
      vertexShader: GLUON_VS,
      fragmentShader: SOFT_FS,
      uniforms: { uQ: { value: qPos }, uC: { value: qCol }, uTime: { value: 0 }, uSize: { value: pointScale * 0.24 }, uOn: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const gluons = new THREE.Points(gGeo, gMat);
    gluons.frustumCulled = false;
    root.add(gluons);

    // --- quarks: shaded cores with two halos each
    const tex = haloTexture();
    const quarkGeo = new THREE.SphereGeometry(0.15, 40, 28);
    const quarks = COLORS.map((c, k) => {
      const color = new THREE.Color(...c);
      const mat = new THREE.ShaderMaterial({
        vertexShader: QUARK_VS,
        fragmentShader: QUARK_FS,
        uniforms: { uColor: { value: new THREE.Vector3(...c) }, uTime: { value: 0 }, uLight: { value: 1 } },
      });
      const core = new THREE.Mesh(quarkGeo, mat);
      const near = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      const far = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }));
      near.scale.setScalar(0.95);
      far.scale.setScalar(2.4);
      const group = new THREE.Group();
      group.add(far, near, core);
      root.add(group);
      return {
        group,
        mat,
        near,
        far,
        scale: 1,
        r: 0.86 + rnd() * 0.12,
        tilt: (rnd() - 0.5) * 1.5,
        spin: (rnd() - 0.5) * Math.PI,
        phase: (k * Math.PI * 2) / 3 + (rnd() - 0.5) * 0.5,
        speed: (0.26 + rnd() * 0.2) * (rnd() > 0.5 ? 1 : -1),
        // where it waits before the baryon forms
        free: new THREE.Vector3(Math.cos(k * 2.1 + 0.4) * 3.1, (k - 1) * 1.3, Math.sin(k * 2.1 + 0.4) * 1.4),
      };
    });

    // --- white where the three colours overlap: the vault
    const center = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
    root.add(center);

    // ---------------------------------------------------------------- motion
    const X = new THREE.Vector3(1, 0, 0);
    const Y = new THREE.Vector3(0, 1, 0);
    const orbit = new THREE.Vector3();
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const spin = (0.16 + rnd() * 0.08) * (rnd() > 0.5 ? 1 : -1);
    const plane = { x: 0.9 + (rnd() - 0.5) * 0.5, y: rnd() * Math.PI };
    let shown = progress ? (progress.current ?? 0) : 1;

    const place = (t: number) => {
      const target = progress ? (progress.current ?? 0) : 1;
      shown += (target - shown) * (still ? 1 : 0.1);
      const a = ease(shown);
      const f = focus?.current ?? -1;

      let spread = 0;
      quarks.forEach((q, i) => {
        // The three ride the corners of a breathing, tumbling triangle, so the bag stays centred on them.
        const ang = (i * Math.PI * 2) / 3 + t * spin + Math.sin(t * q.speed * 2 + q.phase) * 0.22;
        const rr = q.r + Math.sin(t * (0.9 + q.speed) + q.phase) * 0.1;
        orbit.set(rr * Math.cos(ang), Math.sin(t * 0.7 + q.phase) * 0.18, rr * Math.sin(ang)).applyAxisAngle(X, plane.x).applyAxisAngle(Y, plane.y);
        q.group.position.lerpVectors(q.free, orbit, a);
        qPos[i].copy(q.group.position);
        spread += q.group.position.length();

        const want = f < 0 ? 1 : f === i ? 1.45 : 0.72;
        q.scale += (want - q.scale) * 0.08;
        q.group.scale.setScalar(q.scale);
        q.mat.uniforms.uTime.value = t + i * 3.1;
        q.mat.uniforms.uLight.value = f < 0 || f === i ? 1 : 0.55;
        q.near.material.opacity = f < 0 || f === i ? 1 : 0.45;
        q.far.material.opacity = (f === i ? 0.55 : 0.3) * (0.6 + 0.4 * a);
      });

      const bound = Math.max(0, (a - 0.55) / 0.45);
      gMat.uniforms.uTime.value = t;
      gMat.uniforms.uOn.value = bound * (f < 0 ? 1 : 0.75);
      seaMat.uniforms.uTime.value = t;
      seaMat.uniforms.uOn.value = 0.25 + 0.75 * a;
      seaMat.uniforms.uSpread.value = 1.9 - 0.9 * a;
      shellMat.uniforms.uOn.value = a;
      shell.scale.setScalar(1 + (1 - a) * 0.5);

      center.position.copy(qPos[0]).add(qPos[1]).add(qPos[2]).multiplyScalar(1 / 3);
      const tight = Math.max(0, 1 - spread / 3 / 1.4);
      center.material.opacity = (0.4 + 0.5 * tight) * bound * (f < 0 ? 1 : 0.5) * (0.85 + 0.15 * Math.sin(t * 1.4));
      center.scale.setScalar(1.3 + 0.6 * tight);

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      root.rotation.set(baseRot.x + pointer.y * 0.35, baseRot.y + t * 0.06 + pointer.x * 0.5, baseRot.z);
      camera.position.y = Math.sin(t * 0.4) * 0.06;
      camera.lookAt(0, 0, 0);
    };

    const size = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the whole bag in frame on tall, narrow boxes
      camera.position.z = (w / h < 0.85 ? 6.2 / Math.max(0.55, w / h / 0.85) : 6.2) / scale;
      if (shiftX || shiftY) camera.setViewOffset(w, h, -w * shiftX, -h * shiftY, w, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };
    size();

    let raf = 0;
    let visible = false;
    let gpuReady = false;
    let disposed = false;
    let t0 = performance.now();
    const frame = () => {
      place(still ? 4 : (performance.now() - t0) / 1000);
      renderer.render(scene, camera);
    };
    // The first second or two of motion decides whether this device can carry it: under about 20 frames
    // a second it cannot, and the caller swaps in the still picture. The opening frames do not count.
    let last = 0;
    let seen = 0;
    const gaps: number[] = [];
    const judge = (now: number) => {
      const gap = now - last;
      last = now;
      if (!onSlow || gaps.length >= 40 || gap > 1000 || ++seen <= 10) return false;
      gaps.push(gap);
      const total = gaps.reduce((a, b) => a + b, 0);
      if (gaps.length < 40 && total < 2500) return false;
      const middle = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
      gaps.length = 40; // judged once
      return middle > 50;
    };
    const loop = (now: number) => {
      if (judge(now)) {
        onSlow!();
        return;
      }
      frame();
      if (visible && !still && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!gpuReady) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    // Compile every shader off the main thread where the browser allows it, so the page never stalls on it.
    const reveal = () => {
      if (disposed) return;
      gpuReady = true;
      t0 = performance.now();
      frame();
      canvas.style.opacity = "1";
      el.dataset.live = "";
      if (visible && !still) start();
    };
    renderer.compileAsync(scene, camera).then(reveal, reveal);

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    const onLeave = () => {
      pointer.tx = 0;
      pointer.ty = 0;
    };
    if (interactive && !still) {
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerleave", onLeave);
    }

    const ro = new ResizeObserver(() => {
      size();
      if (gpuReady) frame();
    });
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !still) start();
      else cancelAnimationFrame(raf);
    });
    io.observe(el);
    const onVis = () => visible && !still && !document.hidden && start();
    document.addEventListener("visibilitychange", onVis);
    // with reduced motion, still follow scroll progress without the idle animation
    const onScroll = () => still && progress && gpuReady && frame();
    if (still && progress) window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      disposed = true;
      delete el.dataset.live;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
      });
      tex.dispose();
      renderer.dispose();
      canvas.remove();
    };
}
