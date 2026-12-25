import {
  BufferAttribute,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  CircleGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Object3D,
} from "three";
import { heightStops, hex, rampRgb } from "@/lib/colors";
import { disposeTree } from "./engine";

/** Removes objects from their parent and frees their GPU memory. */
export function remove(...objects: Object3D[]) {
  for (const o of objects) {
    o.removeFromParent();
    disposeTree(o);
  }
}

/** Empties a group and frees everything that was in it. */
export function clearGroup(group: Group) {
  remove(...group.children.slice());
}

/** Eases a value towards a target at the same speed on every frame rate. */
export function approach(current: number, target: number, dt: number, rate = 8): number {
  if (!Number.isFinite(target)) return current;
  const next = current + (target - current) * (1 - Math.exp(-rate * dt));
  return Math.abs(target - next) < 1e-4 ? target : next;
}

export interface LabelOptions {
  /** Height of one text line in world units. */
  size?: number;
  color?: string;
  background?: string | null;
  bold?: boolean;
  /** Draw on top of everything else. */
  overlay?: boolean;
}

/** Text that always faces the camera. Call setText to change it: the texture is reused. */
export class Label extends Sprite {
  private readonly canvas = document.createElement("canvas");
  private readonly opts: Required<LabelOptions>;
  private text = "";
  private ink: string;

  constructor(text: string, opts: LabelOptions = {}) {
    super(new SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
    this.opts = {
      size: 0.42, color: hex.text, background: "rgba(11,20,24,0.78)", bold: false, overlay: true, ...opts,
    };
    this.ink = this.opts.color;
    this.material.depthTest = !this.opts.overlay;
    this.renderOrder = this.opts.overlay ? 10 : 0;
    this.setText(text);
  }

  /** Draws the same text again, for when the web font arrives late. */
  redraw() {
    const text = this.text;
    this.text = "";
    this.setText(text);
  }

  setText(text: string, color = this.ink) {
    if (text === this.text && color === this.ink) return;
    this.text = text;
    this.ink = color;
    const px = 44;
    const g = this.canvas.getContext("2d")!;
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";
    const font = `${this.opts.bold ? 700 : 500} ${px}px ${family}`;
    g.font = font;
    const pad = this.opts.background ? 18 : 4;
    const w = Math.max(2, Math.ceil(g.measureText(text).width) + pad * 2);
    const h = px + 20;
    // A texture cannot change size on the GPU, so make a new one when it must.
    const resized = this.canvas.width !== w || this.canvas.height !== h;
    this.canvas.width = w;
    this.canvas.height = h;
    g.font = font;
    if (this.opts.background) {
      g.fillStyle = this.opts.background;
      g.beginPath();
      g.roundRect(0, 0, w, h, 14);
      g.fill();
    }
    g.fillStyle = color;
    g.textBaseline = "middle";
    g.fillText(text, pad, h / 2 + 3);
    if (resized || !this.material.map) {
      this.material.map?.dispose();
      const map = new CanvasTexture(this.canvas);
      map.colorSpace = SRGBColorSpace;
      map.minFilter = LinearFilter;
      map.generateMipmaps = false;
      this.material.map = map;
      this.material.needsUpdate = true;
    } else {
      this.material.map.needsUpdate = true;
    }
    const s = this.opts.size * 1.45;
    this.scale.set((s * w) / h, s, 1);
  }
}

/** The survey table every scene stands on: a faint grid that fades out at the rim. */
export function createFloor(radius = 26, cell = 1, y = 0): Mesh {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uInk: { value: new Color(hex.lineStrong) },
      uRadius: { value: radius },
      uCell: { value: cell },
    },
    vertexShader: `
      varying vec2 vP;
      void main() {
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uInk; uniform float uRadius; uniform float uCell;
      varying vec2 vP;
      float grid(float cell) {
        vec2 c = vP / cell;
        vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), vec2(1e-5));
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        float fade = 1.0 - smoothstep(0.25, 1.0, length(vP) / uRadius);
        float a = (grid(uCell) * 0.16 + grid(uCell * 5.0) * 0.22) * fade;
        gl_FragColor = vec4(uInk, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new CircleGeometry(radius, 64), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

export interface TerrainOptions {
  /** Width (x) and depth (z) in world units. */
  width: number;
  depth: number;
  segments?: number;
  /** World height between contour lines. 0 turns them off. */
  contour?: number;
  stops?: readonly string[];
}

/**
 * A height field over x and z. Call `shape` with a height function, and
 * optionally a colour function returning 0-255 channels.
 */
export class Terrain extends Mesh<PlaneGeometry, MeshStandardMaterial> {
  private readonly opts: Required<TerrainOptions>;

  constructor(options: TerrainOptions) {
    const opts = { segments: 96, contour: 0.4, stops: heightStops as readonly string[], ...options };
    const geometry = new PlaneGeometry(opts.width, opts.depth, opts.segments, opts.segments);
    geometry.rotateX(-Math.PI / 2);
    geometry.setAttribute(
      "color",
      new BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3),
    );
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide });
    if (opts.contour > 0) addContours(material, opts.contour);
    super(geometry, material);
    this.opts = opts;
    this.receiveShadow = true;
  }

  shape(
    height: (x: number, z: number) => number,
    tint?: (x: number, z: number, y: number) => [number, number, number],
  ) {
    const pos = this.geometry.attributes.position as BufferAttribute;
    const col = this.geometry.attributes.color as BufferAttribute;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const raw = height(pos.getX(i), pos.getZ(i));
      const y = Number.isFinite(raw) ? raw : 0;
      pos.setY(i, y);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    const c = new Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const [r, g, b] = tint
        ? tint(pos.getX(i), pos.getZ(i), y)
        : rampRgb(this.opts.stops, (y - lo) / (hi - lo || 1));
      c.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
    this.geometry.computeBoundingBox();
  }
}

/** Draws map-style contour lines on a standard material, one pixel wide at any zoom. */
export function addContours(material: MeshStandardMaterial, spacing: number, ink: string = hex.text, opacity = 0.34) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSpacing = { value: spacing };
    shader.uniforms.uContourInk = { value: new Color(ink) };
    shader.uniforms.uContourOpacity = { value: opacity };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vContourY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvContourY = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vContourY; uniform float uSpacing; uniform vec3 uContourInk; uniform float uContourOpacity;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float cY = vContourY / uSpacing;
        float cW = fwidth(cY);
        float cL = (1.0 - min(abs(fract(cY - 0.5) - 0.5) / max(cW, 1e-5), 1.0)) * step(1e-5, cW);
        // Fade out where lines would crowd into a solid patch.
        cL *= 1.0 - smoothstep(0.25, 0.7, cW);
        diffuseColor.rgb = mix(diffuseColor.rgb, uContourInk, cL * uContourOpacity);`,
      );
  };
}

export const matte = (ink: string, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) =>
  new MeshStandardMaterial({ color: ink, roughness: 0.7, ...extra });

/** A material that glows in its own colour. */
export const glow = (ink: string, intensity = 0.8) =>
  new MeshStandardMaterial({ color: ink, emissive: ink, emissiveIntensity: intensity, roughness: 0.5 });
