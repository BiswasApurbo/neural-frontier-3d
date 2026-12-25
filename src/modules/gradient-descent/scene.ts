import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3 } from "three";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Point3 } from "@/lib/engine/fatlines";
import { Label, Terrain, createFloor, glow } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { RANGE, landscapes, type LandscapeId, type Run, type Vec2 } from "@/lib/ml/gradient";

export interface ValleyState {
  land: LandscapeId;
  run: Run;
  previous: Run | null;
  learningRate: number;
}
export type ValleyEvent = { type: "drop"; w: Vec2 };

/** World units per parameter unit. */
const SCALE = 2;
const TOP = 3.6;

/** Heights are the true loss, scaled so every landscape fits the same table. */
export function heightOf(id: LandscapeId): (x: number, y: number) => number {
  const { loss } = landscapes[id];
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 60; i++)
    for (let j = 0; j <= 60; j++) {
      const v = loss([(i / 30 - 1) * RANGE, (j / 30 - 1) * RANGE]);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  return (x, y) => Math.min(((loss([x, y]) - lo) / (hi - lo)) * TOP, TOP * 1.6);
}

export const createValley: CreateScene<ValleyState, ValleyEvent> = ({ engine, scene, emit }, initial) => {
  scene.add(createFloor(24, 1, -0.05));
  const terrain = new Terrain({ width: RANGE * 2 * SCALE, depth: RANGE * 2 * SCALE, segments: 110, contour: 0.24 });
  scene.add(terrain);

  const trail = new FatLines(600, 4, hex.amber);
  const oldTrail = new FatLines(600, 2.5, hex.blue, 0.8);
  scene.add(trail, oldTrail);

  const ball = new Mesh(new SphereGeometry(0.24, 32, 20), glow(hex.amber, 0.75));
  ball.castShadow = true;
  scene.add(ball);

  const arrow = new Group();
  const shaft = new Mesh(new CylinderGeometry(0.05, 0.05, 1, 10), glow(hex.text, 0.35));
  const tip = new Mesh(new ConeGeometry(0.15, 0.32, 14), glow(hex.text, 0.35));
  arrow.add(shaft, tip);
  scene.add(arrow);

  const flags = new Group();
  scene.add(flags);
  const flag = () => {
    const ring = new Mesh(new RingGeometry(0.3, 0.38, 40), new MeshStandardMaterial({ color: hex.teal, emissive: hex.teal, side: 2 }));
    ring.rotation.x = -Math.PI / 2;
    return ring;
  };
  const rings = [flag(), flag()];
  flags.add(...rings);
  const lost = new Label("Steps too big: the ball left the map", { color: "#ff8d78", size: 0.4 });
  lost.position.set(0, TOP + 1.6, 0);
  lost.visible = false;
  scene.add(lost);

  let land: LandscapeId | null = null;
  let height = heightOf(initial.land);
  let state = initial;
  const target = new Vector3();
  let fresh = true;

  const spot = (w: Vec2, lift = 0): Point3 => {
    const x = Math.min(Math.max(w[0], -RANGE * 1.6), RANGE * 1.6);
    const y = Math.min(Math.max(w[1], -RANGE * 1.6), RANGE * 1.6);
    return [x * SCALE, height(x, y) + lift, y * SCALE];
  };
  /** Follows the ground between two steps, so the trail never cuts through a hill. */
  const drape = (path: readonly Vec2[]): Point3[] => {
    const recent = path.slice(-150);
    const out: Point3[] = recent.length ? [spot(recent[0], 0.07)] : [];
    for (let i = 1; i < recent.length; i++)
      for (let k = 1; k <= 4; k++) {
        const t = k / 4;
        const [a, b] = [recent[i - 1], recent[i]];
        out.push(spot([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], 0.07));
      }
    return out;
  };
  const up = new Vector3(0, 1, 0);
  const turn = new Quaternion();

  return {
    update(next) {
      const { run } = next;
      if (next.land !== land) {
        land = next.land;
        height = heightOf(land);
        terrain.shape((x, z) => height(x / SCALE, z / SCALE));
        rings.forEach((ring, i) => {
          const m = landscapes[next.land].minima[i];
          ring.visible = !!m;
          if (m) ring.position.set(...spot(m, 0.06));
        });
        fresh = true;
      }
      if (run.steps === 0 || run.steps < state.run.steps) fresh = true;
      state = next;
      target.set(...spot(run.w, 0.24));
      trail.setPath(drape(run.path));
      oldTrail.setPath(next.previous ? drape(next.previous.path) : []);
      lost.visible = run.status === "diverged";

      // The arrow is the next plain step: learning rate times slope, downhill.
      const step = new Vector3(-run.gradient[0], 0, -run.gradient[1]).multiplyScalar(next.learningRate * SCALE);
      const length = Math.min(step.length(), 5);
      arrow.visible = run.status !== "diverged" && length > 0.03;
      if (arrow.visible) {
        const size = Math.max(length, 0.5);
        shaft.scale.y = size;
        shaft.position.y = size / 2;
        tip.position.y = size + 0.1;
        arrow.setRotationFromQuaternion(turn.setFromUnitVectors(up, step.normalize()));
      }
    },
    frame(dt) {
      if (fresh || engine.reducedMotion) ball.position.copy(target);
      else ball.position.lerp(target, 1 - Math.exp(-16 * dt));
      fresh = false;
      arrow.position.copy(ball.position).y += 0.12;
      return ball.position.distanceToSquared(target) > 1e-6;
    },
    tap(ray) {
      const hit = hitObject(ray, terrain);
      if (hit) emit({ type: "drop", w: [hit.point.x / SCALE, hit.point.z / SCALE] });
    },
  };
};
