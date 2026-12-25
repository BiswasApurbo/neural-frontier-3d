import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Point3 } from "@/lib/engine/fatlines";
import { Label, approach, createFloor, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { GRID } from "@/lib/ml/digits";
import { argmax } from "@/lib/ml/math";
import { strongestSignals, type Signal } from "@/lib/ml/network";
import type { CathedralEvent, CathedralState, Selected } from "./model";

const LAYER_X = [-5.4, -1.6, 1.8, 5.2];
const LINES = 70;
const DARK = new Color("#24383f");
const LIT = new Color(hex.amber);

/** A pointed Gothic arch: straight pillars, then two arcs meeting at the top. `t` runs 0 to 1. */
function archPoint(t: number, half: number, pillar: number): [y: number, z: number] {
  const arc = (Math.PI / 3) * 2 * half;
  const total = 2 * (pillar + arc);
  let d = t * total;
  const side = d <= total / 2 ? -1 : 1;
  if (side === 1) d = total - d;
  if (d <= pillar) return [d, side * half];
  const a = (d - pillar) / (2 * half);
  return [pillar + 2 * half * Math.sin(a), side * (2 * half * Math.cos(a) - half)];
}

const place = (layer: number, i: number): Point3 => {
  const x = LAYER_X[layer];
  if (layer === 0) return [x, 5.55 - Math.floor(i / GRID) * 0.33, (i % GRID) * 0.33 - 2.145];
  if (layer === 1) return [x, ...withLift(archPoint((i + 0.5) / 32, 2.5, 2.2))];
  if (layer === 2) return [x, ...withLift(archPoint((i + 0.5) / 16, 1.9, 1.7))];
  return [x, 1.15, i * 0.78 - 3.51];
};
const withLift = ([y, z]: [number, number]): [number, number] => [y + 0.35, z];

/** A standard material whose instances glow in their own colour. */
function glowing(strength: number) {
  const m = new MeshStandardMaterial({ roughness: 0.45 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * ${strength.toFixed(2)};`,
    );
  };
  return m;
}

export const createCathedral: CreateScene<CathedralState, CathedralEvent> = ({ engine, scene, emit }) => {
  scene.add(createFloor(24, 1));

  // The building: one arch per hidden layer, plus two empty ones that shape the nave.
  const stone = matte("#8fa3a1", { roughness: 0.85 });
  const frame = (x: number, half: number, pillar: number, radius: number) => {
    const points = Array.from({ length: 81 }, (_, i) => {
      const [y, z] = archPoint(i / 80, half, pillar);
      return new Vector3(x, y, z);
    });
    const tube = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 120, radius, 8), stone);
    tube.castShadow = true;
    scene.add(tube);
  };
  frame(LAYER_X[0], 2.75, 3.1, 0.09);
  frame(LAYER_X[1], 2.85, 2.35, 0.1);
  frame(LAYER_X[2], 2.25, 1.85, 0.1);
  frame(LAYER_X[3] + 0.9, 4.3, 0.4, 0.1);
  const altar = new Mesh(new BoxGeometry(1.1, 0.8, 8), matte("#3a545b"));
  altar.position.set(LAYER_X[3], 0.4, 0);
  altar.receiveShadow = altar.castShadow = true;
  scene.add(altar);

  // Neurons. Every layer is one instanced mesh, coloured by activation.
  const tile = new BoxGeometry(0.09, 0.29, 0.29);
  const ball = new SphereGeometry(0.17, 20, 14);
  const counts = [GRID * GRID, 32, 16, 10];
  const matrix = new Matrix4();
  const layers = counts.map((n, l) => {
    const mesh = new InstancedMesh(l === 0 ? tile : ball, glowing(l === 0 ? 0.55 : 0.75), n);
    mesh.userData.layer = l;
    for (let i = 0; i < n; i++) {
      mesh.setMatrixAt(i, matrix.makeTranslation(...place(l, i)));
      mesh.setColorAt(i, DARK);
    }
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return { mesh, now: new Float32Array(n), goal: new Float32Array(n) };
  });

  // One candle per digit. Its height is the probability.
  const flame = new InstancedMesh(new BoxGeometry(0.42, 1, 0.42).translate(0, 0.5, 0), glowing(0.45), 10);
  for (let i = 0; i < 10; i++) flame.setColorAt(i, LIT);
  flame.frustumCulled = false;
  scene.add(flame);
  const digits = Array.from({ length: 10 }, (_, i) => {
    const l = new Label(String(i), { size: 0.55, background: null, bold: true });
    const [x, , z] = place(3, i);
    l.position.set(x - 0.9, 0.55, z);
    scene.add(l);
    return l;
  });
  ["Picture", "32 neurons", "16 neurons", "Answer"].forEach((text, l) => {
    const label = new Label(text, { size: 0.4, color: hex.muted });
    label.position.set(LAYER_X[l], [8.5, 7.9, 6.3, 8.6][l], 0);
    scene.add(label);
  });

  const lines = [0, 1, 2].map(() => {
    const l = new FatLines(LINES, 1.8, hex.amber, 0.75);
    scene.add(l);
    return l;
  });
  const pulses = new InstancedMesh(new SphereGeometry(0.075, 8, 6), glowing(1), LINES);
  pulses.frustumCulled = false;
  pulses.visible = false;
  scene.add(pulses);

  const ring = new Mesh(new TorusGeometry(0.3, 0.035, 8, 36), new MeshStandardMaterial({ color: hex.text, emissive: hex.text }));
  ring.rotation.y = Math.PI / 2;
  const halo = new Group();
  halo.add(ring);
  scene.add(halo);

  let state: CathedralState | null = null;
  let signals: Signal[][] = [[], [], []];
  let travel = { layer: -1, t: 1 };
  const ink = new Color();
  const quiet = new Color("#1b2c32");
  const still = new Quaternion();
  const size = new Vector3();
  const at = new Vector3();

  const paint = (all: Signal[][]) =>
    all.forEach((list, l) => {
      const peak = Math.max(...list.map((s) => Math.abs(s.value)), 1e-6);
      lines[l].setSegments(
        list.map((s) => ({
          from: place(l, s.from),
          to: place(l + 1, s.to),
          color: `#${ink.set(quiet).lerp(new Color(s.value > 0 ? hex.amber : hex.blue), 0.25 + 0.75 * (Math.abs(s.value) / peak)).getHexString()}`,
        })),
      );
      if (state && state.stage <= l) lines[l].visible = false;
    });

  return {
    update(next) {
      const { net, pass, stage, selected } = next;
      if (state && stage === state.stage + 1 && !engine.reducedMotion) travel = { layer: stage - 1, t: 0 };
      state = next;
      layers.forEach(({ goal }, l) => {
        const a = pass.activations[l];
        // Hidden activations have no upper limit, so each layer is shown relative to its strongest neuron.
        const top = l === 1 || l === 2 ? Math.max(...a, 1e-6) : 1;
        for (let i = 0; i < goal.length; i++) goal[i] = stage >= l ? a[i] / top : 0;
      });
      // With a neuron chosen, show only what goes into and out of it.
      signals = strongestSignals(net, pass, selected ? 1e9 : LINES).map((list, l) =>
        selected
          ? list
              .filter((s) => (l === selected.layer - 1 && s.to === selected.index) || (l === selected.layer && s.from === selected.index))
              .slice(0, LINES)
          : list,
      );
      paint(signals);
      halo.visible = selected !== null;
      if (selected) halo.position.set(...place(selected.layer, selected.index));
      const best = argmax(pass.activations[3]);
      digits.forEach((d, i) => d.setText(String(i), stage >= 3 && i === best ? hex.amber : hex.muted));
    },
    frame(dt) {
      let moving = false;
      layers.forEach(({ mesh, now, goal }, l) => {
        let changed = false;
        for (let i = 0; i < now.length; i++) {
          if (now[i] === goal[i]) continue;
          now[i] = engine.reducedMotion ? goal[i] : approach(now[i], goal[i], dt, 7);
          changed = true;
          mesh.setColorAt(i, ink.copy(DARK).lerp(LIT, Math.min(now[i], 1)));
          if (l === 3) {
            const [x, y, z] = place(3, i);
            flame.setMatrixAt(i, matrix.compose(at.set(x, y + 0.2, z), still, size.set(1, Math.max(now[i] * 5, 0.001), 1).multiplyScalar(now[i] < 0.004 ? 0.001 : 1)));
          }
        }
        if (changed) {
          moving = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          if (l === 3) flame.instanceMatrix.needsUpdate = true;
        }
      });
      if (travel.t < 1) {
        moving = true;
        travel.t = Math.min(travel.t + dt / 0.7, 1);
        const list = signals[travel.layer] ?? [];
        pulses.count = list.length;
        pulses.visible = list.length > 0 && travel.t < 1;
        list.forEach((s, i) => {
          const a = place(travel.layer, s.from);
          const b = place(travel.layer + 1, s.to);
          const t = travel.t;
          pulses.setMatrixAt(i, matrix.makeTranslation(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t));
          pulses.setColorAt(i, ink.set(s.value > 0 ? hex.amber : hex.blue));
        });
        pulses.instanceMatrix.needsUpdate = true;
        if (pulses.instanceColor) pulses.instanceColor.needsUpdate = true;
      }
      return moving;
    },
    tap(ray) {
      const hit = hitObject(ray, layers.slice(1).map((l) => l.mesh));
      const picked: Selected | null =
        hit?.instanceId === undefined ? null : { layer: hit.object.userData.layer as number, index: hit.instanceId };
      const same = picked && state?.selected?.layer === picked.layer && state.selected.index === picked.index;
      emit({ type: "select", at: same ? null : picked });
    },
  };
};
