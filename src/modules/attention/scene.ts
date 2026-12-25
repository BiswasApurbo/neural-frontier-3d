import {
  BufferAttribute,
  BufferGeometry,
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Segment } from "@/lib/engine/fatlines";
import { Label, approach, glow, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { createRng } from "@/lib/ml/rng";
import { MAX_WORDS } from "@/lib/ml/words";
import { ALL, BLEND, headColor, readings, recipe, shortWord, type ObservatoryEvent, type ObservatoryState, type Reading } from "./shared";

const HEADS = 4;
const BITS = 22;
const ARCS = MAX_WORDS * HEADS;
const BEADS = 60;
const ORB_Y = 2.15;
const BAR = 1.25;
const FLOOR = 0;

/** Words stand on a shallow curve that opens towards the visitor. */
function spotOf(i: number, n: number): { x: number; z: number; row: number } {
  const gap = Math.min(2.1, 13.2 / Math.max(n - 1, 1));
  const x = (i - (n - 1) / 2) * gap;
  return { x, z: -1.6 + x * x * 0.035, row: n > 2 ? i % 2 : 0 };
}

export const createObservatory: CreateScene<ObservatoryState, ObservatoryEvent> = ({ engine, scene, emit }) => {
  // A round stone floor, a brass rail and the ribs of an open dome under the stars.
  const stone = new Mesh(new CylinderGeometry(9.2, 9.5, 0.4, 96), matte("#0b1f29", { roughness: 1 }));
  stone.position.y = FLOOR - 0.2;
  stone.receiveShadow = true;
  const brass = new MeshStandardMaterial({ color: "#a98a4e", roughness: 0.45, metalness: 0.35 });
  const rail = new Mesh(new TorusGeometry(9.2, 0.07, 10, 128), brass);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 0.03;
  const inlay = new Mesh(new TorusGeometry(6.4, 0.025, 6, 128), brass);
  inlay.rotation.x = Math.PI / 2;
  inlay.position.y = 0.005;
  scene.add(stone, rail, inlay);

  const ribs = new FatLines(9 * 24 + 3 * 64, 1.5, hex.lineStrong, 0.3);
  const dome: Segment[] = [];
  const R = 9.2;
  const onDome = (a: number, e: number) => [R * Math.cos(e) * Math.cos(a), R * 0.92 * Math.sin(e), R * Math.cos(e) * Math.sin(a)] as const;
  for (let r = 0; r < 9; r++) {
    // Only the far half is built, so the ribs never cross the words.
    const a = Math.PI + (r / 8) * Math.PI;
    for (let k = 0; k < 24; k++) dome.push({ from: onDome(a, (k / 24) * 1.35), to: onDome(a, ((k + 1) / 24) * 1.35) });
  }
  for (const e of [0.45, 0.9, 1.35])
    for (let k = 0; k < 64; k++) dome.push({ from: onDome(Math.PI + (k / 64) * Math.PI, e), to: onDome(Math.PI + ((k + 1) / 64) * Math.PI, e) });
  ribs.setSegments(dome);
  scene.add(ribs);

  const rng = createRng(12);
  const sky = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const [a, e] = [rng.range(0, Math.PI * 2), rng.range(-0.1, 1.4)];
    sky.set([40 * Math.cos(e) * Math.cos(a), 40 * Math.sin(e), 40 * Math.cos(e) * Math.sin(a)], i * 3);
  }
  const stars = new BufferGeometry();
  stars.setAttribute("position", new BufferAttribute(sky, 3));
  scene.add(new Points(stars, new PointsMaterial({ color: "#cfe0e2", size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.6, fog: false })));

  const orbShape = new SphereGeometry(0.27, 28, 18);
  const standShape = new CylinderGeometry(0.3, 0.38, 0.22, 24);
  const postShape = new CylinderGeometry(0.03, 0.03, ORB_Y - 0.2, 8);
  const zoneShape = new CylinderGeometry(0.6, 0.6, 3.4, 8);
  const postInk = matte(hex.line);
  const zoneInk = new MeshBasicMaterial({ visible: false });
  const words = Array.from({ length: MAX_WORDS }, () => {
    const group = new Group();
    const orb = new Mesh(orbShape, glow("#8fb4c4", 0.35));
    orb.position.y = ORB_Y;
    orb.castShadow = true;
    const stand = new Mesh(standShape, brass);
    stand.position.y = 0.11;
    stand.castShadow = stand.receiveShadow = true;
    const post = new Mesh(postShape, postInk);
    post.position.set(0, ORB_Y / 2, -0.12);
    const zone = new Mesh(zoneShape, zoneInk);
    zone.position.y = 1.3;
    const name = new Label("", { size: 0.4, bold: true });
    const value = new Label("", { size: 0.32, background: "rgba(11,20,24,0.62)" });
    group.add(orb, stand, post, zone, name, value);
    scene.add(group);
    return { group, orb, zone, name, value };
  });

  const bars = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), ARCS);
  bars.castShadow = true;
  bars.frustumCulled = false;
  const tubes = new InstancedMesh(new CylinderGeometry(1, 1, 1, 10, 1), new MeshBasicMaterial(), ARCS * BITS);
  tubes.frustumCulled = false;
  const beads = new InstancedMesh(new SphereGeometry(0.125, 14, 10), glow("#ffe3a8", 1.1), BEADS);
  beads.frustumCulled = false;
  const ink = new Color(hex.amber);
  for (let i = 0; i < ARCS * BITS; i++) {
    if (i < ARCS) bars.setColorAt(i, ink);
    tubes.setColorAt(i, ink);
  }
  scene.add(bars, tubes, beads);
  const result = new Label("", { size: 0.44, bold: true, color: "#ffd27d" });
  scene.add(result);
  const helper = new Label("Type a sentence to light up the dome", { size: 0.5 });
  helper.position.set(0, 2.4, 0);
  scene.add(helper);

  let state: ObservatoryState | null = null;
  let shown: Reading[] = [];
  const height = new Float32Array(ARCS);
  const width = new Float32Array(ARCS);
  const aimHeight = new Float32Array(ARCS);
  const aimWidth = new Float32Array(ARCS);
  /** How far the arcs have grown out of the asking word, and how far the blend has flowed. */
  let reach = 1;
  let flow = 1;
  let moving = true;

  const m = new Matrix4();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const [a, b, along, mid, size] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const gone = new Matrix4().makeScale(0, 0, 0);

  /** A point on the arc between two words, or on the loop a word makes to itself. */
  const arcPoint = (from: number, to: number, lane: number, t: number, out: Vector3) => {
    const n = shown.length;
    const p = spotOf(from, n);
    if (from === to) {
      const r = 0.34 + lane * 0.09;
      const angle = -Math.PI / 2 + t * Math.PI * 2;
      return out.set(p.x + r * Math.cos(angle), ORB_Y + 0.3 + r + r * Math.sin(angle), p.z);
    }
    const q = spotOf(to, n);
    const far = Math.hypot(p.x - q.x, p.z - q.z);
    const rise = 0.55 + far * 0.3 + lane * 0.22;
    return out.set(p.x + (q.x - p.x) * t, ORB_Y + 0.22 + rise * 4 * t * (1 - t), p.z + (q.z - p.z) * t + lane * 0.05 * Math.sin(Math.PI * t));
  };

  const pose = () => {
    if (!state) return;
    const n = shown.length;
    const all = state.head === ALL;
    for (let k = 0; k < ARCS; k++) {
      const j = Math.floor(k / HEADS);
      const lane = k % HEADS;
      if (j >= n || height[k] < 0.004) bars.setMatrixAt(k, gone);
      else {
        const p = spotOf(j, n);
        const wide = all ? 0.13 : 0.34;
        const h = height[k] * BAR;
        m.makeScale(wide, h, 0.2);
        m.setPosition(p.x + (all ? (lane - 1.5) * 0.15 : 0), 0.22 + h / 2, p.z + 0.12);
        bars.setMatrixAt(k, m);
      }
      for (let s = 0; s < BITS; s++) {
        const i = k * BITS + s;
        const [t0, t1] = [s / BITS, (s + 1) / BITS];
        if (j >= n || width[k] < 0.004 || t0 > reach) {
          tubes.setMatrixAt(i, gone);
          continue;
        }
        const row = all ? lane : 0;
        arcPoint(state.query, j, row, t0, a);
        arcPoint(state.query, j, row, Math.min(t1, reach), b);
        along.subVectors(b, a);
        const length = along.length();
        if (length < 1e-5) {
          tubes.setMatrixAt(i, gone);
          continue;
        }
        turn.setFromUnitVectors(up, along.divideScalar(length));
        // A little overlap closes the gaps at the bends.
        tubes.setMatrixAt(i, m.compose(mid.addVectors(a, b).multiplyScalar(0.5), turn, size.set(width[k], length * 1.12, width[k])));
      }
    }
    bars.instanceMatrix.needsUpdate = tubes.instanceMatrix.needsUpdate = true;

    // Beads carry each word's values to the asking word, as many as its share.
    let used = 0;
    if (flow < 1)
      for (let j = 0; j < n; j++) {
        const total = (shown[j].shares ?? []).reduce((s, e) => s + e.share, 0) / (all ? HEADS : 1);
        const count = Math.round(total * 24);
        for (let c = 0; c < count && used < BEADS; c++) {
          const t = flow * 1.6 - (c / Math.max(count, 1)) * 0.6;
          if (t <= 0 || t >= 1) continue;
          arcPoint(state.query, j, 0, 1 - t, a);
          m.makeTranslation(a.x, a.y, a.z);
          beads.setMatrixAt(used++, m);
        }
      }
    beads.count = used;
    beads.visible = used > 0;
    beads.instanceMatrix.needsUpdate = true;
  };

  return {
    update(next) {
      const before = state;
      const asked = !before || before.query !== next.query || before.sentence.words !== next.sentence.words || before.head !== next.head;
      state = next;
      shown = readings(next);
      const n = shown.length;
      helper.visible = n === 0;
      aimHeight.fill(0);
      aimWidth.fill(0);
      words.forEach((w, j) => {
        w.group.visible = j < n;
        if (j >= n) return;
        const { x, z, row } = spotOf(j, n);
        const read = shown[j];
        const asking = j === next.query;
        w.group.position.set(x, 0, z);
        w.name.position.set(0, -0.12 - row * 0.62, 0.95 + row * 0.5);
        w.value.position.set(0, ORB_Y - 0.52, 0.42);
        w.name.setText(shortWord(next.sentence.words[j]), asking ? "#ffd27d" : read.hidden ? hex.lineStrong : hex.text);
        w.value.setText(read.text, read.hidden ? hex.muted : hex.text);
        const color = asking ? hex.amber : read.hidden ? "#33474e" : "#8fb4c4";
        const orb = w.orb.material as MeshStandardMaterial;
        orb.color.set(color);
        orb.emissive.set(color);
        orb.emissiveIntensity = asking ? 0.85 : read.hidden ? 0 : 0.35;
        w.orb.scale.setScalar(asking ? 1.25 : 1);
        for (const bar of read.bars) {
          const k = j * HEADS + (next.head === ALL ? bar.head : 0);
          aimHeight[k] = Math.max(bar.height, 0);
          ink.set(read.shares ? headColor[bar.head] : "#9fb3b4");
          bars.setColorAt(k, ink);
          const share = read.shares?.find((s) => s.head === bar.head)?.share;
          // Before the shares are known every word gets the same thin line.
          aimWidth[k] = share === undefined ? (read.hidden ? 0 : 0.014) : share < 0.015 ? 0 : 0.008 + share * (next.head === ALL ? 0.1 : 0.13);
          for (let s = 0; s < BITS; s++) tubes.setColorAt(k * BITS + s, ink);
        }
      });
      if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
      if (tubes.instanceColor) tubes.instanceColor.needsUpdate = true;

      const blend = n > 0 && next.stage === BLEND;
      result.visible = blend;
      if (blend) {
        const { x, z } = spotOf(next.query, n);
        result.setText(`${shortWord(next.sentence.words[next.query])} = ${recipe(next)}`);
        result.position.set(Math.min(Math.max(x, -3.6), 3.6), 5.9, z);
      }
      if (asked) {
        reach = 0;
        width.set(aimWidth);
      }
      flow = blend && (asked || before?.stage !== BLEND) ? 0 : blend ? flow : 1;
      if (!before || engine.reducedMotion) {
        reach = flow = 1;
        height.set(aimHeight);
        width.set(aimWidth);
      }
      moving = true;
    },
    frame(dt) {
      if (!moving) return false;
      if (engine.reducedMotion) {
        reach = flow = 1;
        height.set(aimHeight);
        width.set(aimWidth);
        moving = false;
      } else {
        reach = Math.min(1, reach + dt / 0.45);
        if (reach >= 1) flow = Math.min(1, flow + dt / 1.5);
        moving = reach < 1 || flow < 1;
        for (let k = 0; k < ARCS; k++) {
          height[k] = approach(height[k], aimHeight[k], dt, 10);
          width[k] = approach(width[k], aimWidth[k], dt, 10);
          if (height[k] !== aimHeight[k] || Math.abs(width[k] - aimWidth[k]) > 1e-6) moving = true;
        }
      }
      pose();
      return moving;
    },
    tap(ray) {
      const zones = words.slice(0, shown.length).map((w) => w.zone);
      const hit = hitObject(ray, zones);
      if (hit) emit({ type: "pick", word: zones.findIndex((z) => z === hit.object) });
    },
  };
};
