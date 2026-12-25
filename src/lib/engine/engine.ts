import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MathUtils,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Intersection,
  type Material,
  type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { hex } from "@/lib/colors";
import { TIERS, initialQuality, sampleQuality, type QualityState, type Tier } from "./quality";

export interface CameraSetup {
  position: [number, number, number];
  target?: [number, number, number];
  fov?: number;
  minDistance?: number;
  maxDistance?: number;
  /** Largest angle from straight down, in radians. Keeps the camera above ground. */
  maxPolar?: number;
  /** Below this width-to-height ratio the view widens, so the scene still fits across. */
  fitAspect?: number;
  /** How far panning may move the target from home. */
  panRadius?: number;
}

export interface EngineOptions {
  host: HTMLElement;
  camera: CameraSetup;
  adaptive: boolean;
  tier: Tier;
  reducedMotion: boolean;
  /** Leave the wheel and vertical swipes to the page (for a canvas inside a scrolling page). */
  pageScroll?: boolean;
  /** Return true while something is still moving. */
  onFrame: (dt: number, time: number) => boolean | void;
  onTap?: (ray: Raycaster) => void;
  onHover?: (ray: Raycaster | null) => void;
  onStruggling?: () => void;
  onLost?: () => void;
}

export interface EngineStats {
  fps: number;
  /** Mean CPU time spent producing one frame. */
  cpuMs: number;
  tier: Tier;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  frames: number;
}

const TAP_SLOP = 6;
const MAX_FOV = 58;

/** Owns the renderer, camera, controls and frame loop of one canvas. */
export class Engine {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  readonly controls: OrbitControls;
  readonly stats: EngineStats = {
    fps: 0, cpuMs: 0, tier: 0, drawCalls: 0, triangles: 0, geometries: 0, textures: 0, frames: 0,
  };
  reducedMotion: boolean;

  private readonly opts: EngineOptions;
  private readonly home: { position: Vector3; target: Vector3; panRadius: number };
  private readonly sun: DirectionalLight;
  private readonly ray = new Raycaster();
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private readonly visible: IntersectionObserver;
  private quality: QualityState;
  private raf = 0;
  private onScreen = true;
  /** Something changed that a frame has not shown yet. */
  private dirty = true;
  /** Frames in a row that changed nothing. */
  private quiet = 0;
  private last = 0;
  private time = 0;
  private windowStart = 0;
  private windowFrames = 0;
  private windowCpu = 0;
  private glide: { position: Vector3; target: Vector3; t: number } | null = null;
  private down: { x: number; y: number; id: number } | null = null;
  /** How much further back the camera stands to fit a narrow screen. */
  private back = 1;
  private disposed = false;

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.reducedMotion = opts.reducedMotion;
    this.quality = initialQuality(opts.tier);
    const cam = opts.camera;

    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.type = PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.cssText = "display:block;width:100%;height:100%";
    canvas.setAttribute("aria-hidden", "true");
    opts.host.appendChild(canvas);

    this.camera = new PerspectiveCamera(cam.fov ?? 45, 1, 0.1, 400);
    this.home = {
      position: new Vector3(...cam.position),
      target: new Vector3(...(cam.target ?? [0, 0, 0])),
      panRadius: cam.panRadius ?? 4,
    };
    this.camera.position.copy(this.home.position);

    this.scene.background = new Color(hex.ink);
    const reach = cam.maxDistance ?? 40;
    this.scene.fog = new Fog(hex.ink, reach * 1.1, reach * 2.6);
    this.scene.add(new HemisphereLight("#dcebe6", "#16262b", 1.5));
    this.sun = new DirectionalLight("#fff1d6", 2.4);
    this.sun.position.set(-9, 16, 8);
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -14;
    box.right = box.top = 14;
    box.far = 50;
    this.scene.add(this.sun);

    const c = new OrbitControls(this.camera, canvas);
    c.target.copy(this.home.target);
    c.enableDamping = !opts.reducedMotion;
    c.dampingFactor = 0.1;
    c.minDistance = cam.minDistance ?? 4;
    c.maxDistance = reach;
    c.maxPolarAngle = cam.maxPolar ?? 1.45;
    c.zoomSpeed = 0.7;
    if (opts.pageScroll) {
      c.enableZoom = false;
      c.enablePan = false;
      canvas.style.touchAction = "pan-y";
    }
    c.addEventListener("start", () => {
      this.glide = null;
      this.invalidate();
    });
    c.addEventListener("change", () => this.invalidate());
    this.controls = c;

    this.listen(canvas);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(opts.host);
    this.visible = new IntersectionObserver(([entry]) => {
      this.onScreen = entry.isIntersecting;
      this.wake();
    });
    this.visible.observe(opts.host);
    this.applyTier();
    this.fit();
    this.wake();
  }

  private listen(canvas: HTMLCanvasElement) {
    const { signal } = this.abort;
    const { onTap, onHover } = this.opts;
    canvas.addEventListener(
      "pointerdown",
      (e) => (this.down = e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null),
      { signal },
    );
    canvas.addEventListener(
      "pointerup",
      (e) => {
        const d = this.down;
        this.down = null;
        if (!d || d.id !== e.pointerId || !onTap) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_SLOP) onTap(this.aim(e));
      },
      { signal },
    );
    canvas.addEventListener("pointercancel", () => (this.down = null), { signal });
    if (onHover) {
      canvas.addEventListener(
        "pointermove",
        (e) => {
          if (e.pointerType === "mouse" && !e.buttons) onHover(this.aim(e));
        },
        { signal },
      );
      canvas.addEventListener("pointerleave", () => onHover(null), { signal });
    }
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        if (!this.disposed) this.opts.onLost?.();
      },
      { signal },
    );
    document.addEventListener("visibilitychange", () => this.wake(), { signal });
    // Labels drawn before the web font arrived used a stand-in: draw them again.
    document.fonts.addEventListener(
      "loadingdone",
      () => {
        this.scene.traverse((o) => (o as { redraw?: () => void }).redraw?.());
        this.invalidate();
      },
      { signal },
    );
  }

  private aim(e: PointerEvent): Raycaster {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
      this.camera,
    );
    return this.ray;
  }

  /** Asks for a new frame. The loop sleeps while nothing moves, so call this after any change. */
  invalidate() {
    this.dirty = true;
    this.wake();
  }

  /** Starts the loop unless the canvas is hidden or it already runs. */
  private wake() {
    if (this.disposed) return;
    const active = this.onScreen && !document.hidden;
    if (!active) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (!this.raf) {
      this.last = performance.now();
      this.quiet = 0;
      this.startWindow(this.last);
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  private readonly loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(Math.max((now - this.last) / 1000, 0), 0.1);
    this.last = now;
    this.time += dt;
    const t0 = performance.now();
    const moving = this.opts.onFrame(dt, this.time) === true;
    const turning = this.moveCamera(dt);
    if (moving || turning || this.dirty) {
      this.dirty = false;
      this.quiet = 0;
      this.renderer.render(this.scene, this.camera);
      this.windowCpu += performance.now() - t0;
      this.measure(now);
      return;
    }
    // A pause is not a slow frame: start timing again after it.
    this.startWindow(now);
    if (++this.quiet > 2) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  };

  private startWindow(now: number) {
    this.windowStart = now;
    this.windowFrames = this.windowCpu = 0;
  }

  private measure(now: number) {
    const s = this.stats;
    s.frames++;
    s.drawCalls = this.renderer.info.render.calls;
    s.triangles = this.renderer.info.render.triangles;
    s.geometries = this.renderer.info.memory.geometries;
    s.textures = this.renderer.info.memory.textures;
    this.windowFrames++;
    const span = now - this.windowStart;
    if (span < 1000) return;
    s.fps = (this.windowFrames * 1000) / span;
    s.cpuMs = this.windowCpu / this.windowFrames;
    this.startWindow(now);
    if (!this.opts.adaptive) return;
    const before = this.quality;
    this.quality = sampleQuality(before, s.fps);
    if (this.quality.tier !== before.tier) this.applyTier();
    if (this.quality.struggling && !before.struggling) this.opts.onStruggling?.();
  }

  private applyTier() {
    const { pixelRatio, shadows } = TIERS[this.quality.tier];
    this.stats.tier = this.quality.tier;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      this.sun.castShadow = shadows;
      // Shadow support is compiled into each material.
      this.scene.traverse((o) => {
        const m = (o as { material?: Material | Material[] }).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
      });
    }
    this.fit();
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.opts.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // On a tall, narrow screen the scene must still fit across: widen the lens
    // first, then step back once a wider lens would distort too much.
    const { fov: base = 45, fitAspect = 1.4 } = this.opts.camera;
    const need = Math.tan(MathUtils.degToRad(base) / 2) * Math.max(1, fitAspect / this.camera.aspect);
    const widest = Math.max(Math.tan(MathUtils.degToRad(MAX_FOV) / 2), Math.tan(MathUtils.degToRad(base) / 2));
    this.camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.min(need, widest)));
    this.stepBack(Math.max(1, need / widest));
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private stepBack(scale: number) {
    const ratio = scale / this.back;
    if (Math.abs(ratio - 1) < 1e-3) return;
    this.back = scale;
    this.controls.maxDistance *= ratio;
    const { position, target } = this.home;
    position.sub(target).multiplyScalar(ratio).add(target);
    this.camera.position.sub(this.controls.target).multiplyScalar(ratio).add(this.controls.target);
    const fog = this.scene.fog as Fog;
    fog.near *= ratio;
    fog.far *= ratio;
  }

  /** Returns true while the camera is still on its way. */
  private moveCamera(dt: number): boolean {
    const c = this.controls;
    const gliding = this.glide !== null;
    if (this.glide) {
      const g = this.glide;
      g.t = this.reducedMotion ? 1 : Math.min(g.t + dt / 0.6, 1);
      const k = 1 - Math.pow(1 - g.t, 3);
      this.camera.position.lerp(g.position, k);
      c.target.lerp(g.target, k);
      if (g.t >= 1) this.glide = null;
    }
    // Leash the target so panning can never lose the scene.
    const away = c.target.clone().sub(this.home.target);
    if (away.length() > this.home.panRadius) {
      const back = away.clone().setLength(this.home.panRadius).sub(away);
      c.target.add(back);
      this.camera.position.add(back);
    }
    const turned = c.update();
    if (!Number.isFinite(this.camera.position.lengthSq())) {
      this.camera.position.copy(this.home.position);
      c.target.copy(this.home.target);
    }
    return gliding || turned;
  }

  resetView() {
    this.glide = { position: this.home.position.clone(), target: this.home.target.clone(), t: 0 };
    this.invalidate();
  }

  /** Turns the camera around its target (radians) or zooms by a factor. */
  orbit(theta: number, phi: number, zoom = 1) {
    const c = this.controls;
    this.glide = null;
    const s = new Spherical().setFromVector3(this.camera.position.clone().sub(c.target));
    s.theta += theta;
    s.phi = MathUtils.clamp(s.phi + phi, 0.05, c.maxPolarAngle);
    s.radius = MathUtils.clamp(s.radius * zoom, c.minDistance, c.maxDistance);
    this.camera.position.copy(c.target).add(new Vector3().setFromSpherical(s));
    this.invalidate();
  }

  setReducedMotion(on: boolean) {
    this.reducedMotion = on;
    this.controls.enableDamping = !on;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    this.resize.disconnect();
    this.visible.disconnect();
    this.controls.dispose();
    this.sun.shadow.dispose();
    disposeTree(this.scene);
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Frees the GPU memory of an object and everything beneath it. */
export function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const node = o as Object3D & {
      geometry?: { dispose(): void };
      material?: Material | Material[];
      isInstancedMesh?: boolean;
      dispose?: () => void;
    };
    node.geometry?.dispose();
    const materials = node.material ? [node.material].flat() : [];
    for (const m of materials) {
      for (const value of Object.values(m)) {
        if (value && typeof value === "object" && (value as { isTexture?: boolean }).isTexture)
          (value as { dispose(): void }).dispose();
      }
      m.dispose();
    }
    if (node.isInstancedMesh) node.dispose?.();
  });
}

export function hitObject(ray: Raycaster, targets: Object3D | Object3D[]): Intersection | undefined {
  return ray.intersectObjects([targets].flat(), true)[0];
}
