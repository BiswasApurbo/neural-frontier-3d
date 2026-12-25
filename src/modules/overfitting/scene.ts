import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hex, rampRgb } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Segment } from "@/lib/engine/fatlines";
import { Label, approach, createFloor, glow } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { clamp } from "@/lib/ml/math";
import { MAX_DEGREE, TEST_COUNT, predict, shapes, type Bed, type Dataset, type Fit, type Point, type ShapeId } from "@/lib/ml/regression";

export interface GardenState {
  shape: ShapeId;
  data: Dataset;
  /** One fitted curve per degree, starting at degree 1. */
  beds: readonly Bed[];
  degree: number;
  best: number;
  /** Curves fitted to other training sets. Empty when they are hidden. */
  others: readonly Fit[];
  showTest: boolean;
  showTruth: boolean;
}
export type GardenEvent = { type: "degree"; degree: number };

export const MAX_POINTS = 60;
export const MAX_OTHERS = 12;
/** Heights beyond this are cut off, because a wild curve can reach into the hundreds. */
export const CLIP = 1.8;

/** Healthy green where a curve is close to the truth, scorched where it is far off. */
export const healthStops = ["#2f7d64", "#5b9468", "#b9a766", "#d98a52", "#d8604a"] as const;
export const health = (miss: number) => rampRgb(healthStops, miss / 1.2);

const COLUMNS = 120;
const X = 5.7;
const DEPTH = 0.64;
const FRONT = 3.4;
const high = (y: number) => (clamp(y, -CLIP, CLIP) + CLIP) * 1.2 + 0.12;
const inputAt = (i: number) => (i / COLUMNS) * 2 - 1;

/** One garden bed: a long ridge whose top edge is one real fitted curve. */
class Row extends Mesh<BufferGeometry, MeshStandardMaterial> {
  readonly shown = new Float32Array(COLUMNS + 1);
  readonly target = new Float32Array(COLUMNS + 1);
  private readonly tint = new Float32Array((COLUMNS + 1) * 3);

  constructor(material: MeshStandardMaterial) {
    // Four strips of corners per column: top back, top front, face top, face bottom.
    const n = COLUMNS + 1;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(n * 12 + 24), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(n * 12 + 24), 3));
    const index: number[] = [];
    for (let i = 0; i < COLUMNS; i++)
      for (const strip of [0, 2]) {
        const a = strip * n + i;
        const b = a + n;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const e = n * 4;
    index.push(e, e + 1, e + 2, e + 2, e + 1, e + 3, e + 4, e + 6, e + 5, e + 5, e + 6, e + 7);
    g.setIndex(index);
    super(g, material);
    this.castShadow = this.receiveShadow = true;
    this.frustumCulled = false;
  }

  aim(fit: Fit, truth: (x: number) => number) {
    const c = new Color();
    for (let i = 0; i <= COLUMNS; i++) {
      const y = predict(fit, inputAt(i));
      this.target[i] = high(Number.isFinite(y) ? y : 0);
      const [r, g, b] = health(Math.abs(y - truth(inputAt(i))));
      c.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
      this.tint.set([c.r, c.g, c.b], i * 3);
    }
  }

  /** Moves towards the target. Returns true while still moving. */
  ease(dt: number, jump: boolean): boolean {
    let moving = false;
    for (let i = 0; i <= COLUMNS; i++) {
      const next = jump ? this.target[i] : approach(this.shown[i], this.target[i], dt, 9);
      if (next !== this.shown[i]) moving = true;
      this.shown[i] = next;
    }
    return moving;
  }

  write() {
    const pos = this.geometry.attributes.position as BufferAttribute;
    const col = this.geometry.attributes.color as BufferAttribute;
    const n = COLUMNS + 1;
    const [back, front] = [-DEPTH / 2 + 0.035, DEPTH / 2 - 0.035];
    for (let i = 0; i < n; i++) {
      const x = inputAt(i) * X;
      const y = this.shown[i];
      const [r, g, b] = [this.tint[i * 3], this.tint[i * 3 + 1], this.tint[i * 3 + 2]];
      pos.setXYZ(i, x, y, back);
      pos.setXYZ(n + i, x, y, front);
      pos.setXYZ(2 * n + i, x, y, front);
      pos.setXYZ(3 * n + i, x, 0, front);
      col.setXYZ(i, r, g, b);
      col.setXYZ(n + i, r, g, b);
      col.setXYZ(2 * n + i, r * 0.3 + 0.01, g * 0.3 + 0.012, b * 0.3 + 0.015);
      col.setXYZ(3 * n + i, 0.008, 0.014, 0.018);
    }
    for (let side = 0; side < 2; side++) {
      const x = side ? X : -X;
      const y = this.shown[side ? COLUMNS : 0];
      const at = n * 4 + side * 4;
      pos.setXYZ(at, x, y, back);
      pos.setXYZ(at + 1, x, 0, back);
      pos.setXYZ(at + 2, x, y, front);
      pos.setXYZ(at + 3, x, 0, front);
      for (let k = 0; k < 4; k++) col.setXYZ(at + k, 0.03, 0.055, 0.055);
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
    this.geometry.computeBoundingBox();
  }
}

function flowerGeometry(): BufferGeometry {
  const paint = (g: BufferGeometry, ink: string) => {
    const c = new Color(ink);
    const n = g.attributes.position.count;
    g.setAttribute("color", new BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    return g;
  };
  const parts = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return paint(new CircleGeometry(0.095, 14).translate(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0), hex.amber);
  });
  parts.push(paint(new CircleGeometry(0.085, 16).translate(0, 0, 0.01), "#5d3508"));
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  // Tilt the face up a little, towards the camera.
  return merged.rotateX(-0.35);
}

export const createGarden: CreateScene<GardenState, GardenEvent> = ({ engine, scene, emit }, initial) => {
  scene.add(createFloor(26, 1, -0.02));
  // The newest bed always stands at the front. Older ones move back.
  const beds = new Group();
  scene.add(beds);
  const soil = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const rows = Array.from({ length: MAX_DEGREE }, () => new Row(soil));
  rows.forEach((row, i) => (row.position.z = i * DEPTH));
  beds.add(...rows);

  const tags = rows.map((_, i) => {
    const tag = new Label(String(i + 1), { size: 0.27, background: null, color: hex.muted, overlay: false });
    tag.center.set(0, 0.5);
    tag.position.set(X + 0.2, 0.12, i * DEPTH);
    beds.add(tag);
    return tag;
  });
  const title = new Label("Degree 1", { size: 0.42, bold: true, color: hex.amber });
  title.position.set(-X + 1, 0.05, FRONT + 0.95);
  const axis = new Label("input, from low to high →", { size: 0.27, background: null, color: hex.muted });
  axis.position.set(1.4, 0.05, FRONT + 0.95);
  scene.add(title, axis);

  const plane = FRONT + DEPTH / 2;
  const curve = new FatLines(COLUMNS, 5, hex.amber);
  const truth = new FatLines(COLUMNS, 2.5, hex.text, 0.9);
  const others = new FatLines(COLUMNS * MAX_OTHERS, 1.6, hex.violet, 0.75);
  const trainStems = new FatLines(MAX_POINTS, 2.2, hex.amber, 0.7);
  const testStems = new FatLines(TEST_COUNT, 2.2, hex.blue, 0.65);
  scene.add(others, truth, testStems, trainStems, curve);

  const flowers = new InstancedMesh(flowerGeometry(), new MeshBasicMaterial({ vertexColors: true, side: 2 }), MAX_POINTS);
  const buds = new InstancedMesh(new OctahedronGeometry(0.15), glow(hex.blue, 0.65), TEST_COUNT);
  flowers.frustumCulled = buds.frustumCulled = false;
  scene.add(flowers, buds);

  let state = initial;
  let known: readonly Bed[] | null = null;
  let slide = initial.degree;
  let first = true;
  let moving = true;
  const m = new Matrix4();

  const plant = (mesh: InstancedMesh, points: readonly Point[], z: number) => {
    points.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x * X, high(p.y), z)));
    mesh.count = points.length;
    mesh.instanceMatrix.needsUpdate = true;
  };
  /** A line for each stretch of a curve that is inside the picture. */
  const trace = (f: (x: number) => number, z: number, dashed = false): Segment[] => {
    const out: Segment[] = [];
    for (let i = 1; i <= COLUMNS; i++) {
      if (dashed && i % 4 > 1) continue;
      const [a, b] = [inputAt(i - 1), inputAt(i)];
      const [ya, yb] = [f(a), f(b)];
      if ((ya > CLIP && yb > CLIP) || (ya < -CLIP && yb < -CLIP)) continue;
      out.push({ from: [a * X, high(ya), z], to: [b * X, high(yb), z] });
    }
    return out;
  };
  const front = () => rows[state.degree - 1];
  /** Height of the front bed as drawn, so stems follow it while it grows. */
  const groundAt = (x: number) => {
    const t = clamp((x + 1) / 2, 0, 1) * COLUMNS;
    const i = Math.min(Math.floor(t), COLUMNS - 1);
    const h = front().shown;
    return h[i] + (h[i + 1] - h[i]) * (t - i);
  };
  const stems = (points: readonly Point[], z: number): Segment[] =>
    points.map((p) => ({ from: [p.x * X, groundAt(p.x), z], to: [p.x * X, high(p.y), z] }));

  const drawFront = () => {
    const h = front().shown;
    const edge: Segment[] = [];
    const [lo, top] = [high(-CLIP) + 0.02, high(CLIP) - 0.02];
    for (let i = 1; i <= COLUMNS; i++) {
      if ((h[i] >= top && h[i - 1] >= top) || (h[i] <= lo && h[i - 1] <= lo)) continue;
      edge.push({ from: [inputAt(i - 1) * X, h[i - 1], plane], to: [inputAt(i) * X, h[i], plane] });
    }
    curve.setSegments(edge);
    trainStems.setSegments(stems(state.data.train, plane + 0.03));
    testStems.setSegments(state.showTest ? stems(state.data.test, plane + 0.02) : []);
  };

  return {
    update(next) {
      state = next;
      const f = shapes[next.shape].f;
      if (next.beds !== known) {
        known = next.beds;
        rows.forEach((row, i) => row.aim(next.beds[i].fit, f));
      }
      rows.forEach((row, i) => {
        const on = i < next.degree;
        // A new bed rises out of the ground.
        if (on && !row.visible) row.shown.fill(0);
        row.visible = tags[i].visible = on;
        // Fan the numbers out, so perspective does not pile them up.
        tags[i].position.x = X + 0.25 + (next.degree - i - 1) * 0.16;
        const isBest = next.showTest && i + 1 === next.best;
        tags[i].setText(isBest ? `${i + 1} lowest test error` : String(i + 1), isBest ? "#4cc9b4" : hex.muted);
      });
      title.setText(`Degree ${next.degree}`);
      plant(flowers, next.data.train, plane + 0.1);
      plant(buds, next.showTest ? next.data.test : [], plane + 0.08);
      buds.visible = next.showTest;
      truth.setSegments(next.showTruth ? trace(f, plane + 0.01, true) : []);
      others.setSegments(next.others.flatMap((o) => trace((x) => predict(o, x), plane + 0.005)));
      moving = true;
    },
    frame(dt) {
      if (!moving) return false;
      const jump = first || engine.reducedMotion;
      moving = false;
      for (const row of rows) {
        if (!row.visible) continue;
        if (row.ease(dt, jump)) moving = true;
        row.write();
      }
      const was = slide;
      slide = jump ? state.degree : approach(slide, state.degree, dt, 9);
      if (slide !== was) moving = true;
      beds.position.z = FRONT - (slide - 1) * DEPTH;
      drawFront();
      first = false;
      return moving;
    },
    tap(ray) {
      const hit = hitObject(ray, rows.filter((r) => r.visible));
      const i = hit ? rows.indexOf(hit.object as Row) : -1;
      if (i >= 0) emit({ type: "degree", degree: i + 1 });
    },
  };
};
