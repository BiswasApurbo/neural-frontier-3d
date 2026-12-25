import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { categorical, hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Segment } from "@/lib/engine/fatlines";
import { Label, Terrain, addContours, createFloor, glow, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { MAX_K, NONE, type Cloud, type KMeans, type Point } from "@/lib/ml/kmeans";
import { EDGE, SHORE, crowding } from "./land";

export interface IslandState {
  cloud: Cloud;
  run: KMeans;
  /** Where the keyboard would drop a point. Null until it is used. */
  cursor: Point | null;
  showKinds: boolean;
  showBeams: boolean;
}
export type IslandEvent = { type: "add"; at: Point };

export const MAX_POINTS = 240;
export const NAMES = ["A", "B", "C", "D", "E", "F"] as const;

/** World units per map unit. */
const S = 6;
const LAMP = 1.42;
const TRAIL = 60;

interface CellUniforms {
  uSpots: { value: Vector2[] };
  uInks: { value: Color[] };
  uCount: { value: number };
}

/** Colours the ground by its nearest centroid. The graphics card checks every pixel. */
function paintCells(material: MeshStandardMaterial, cells: CellUniforms, strength: number, name: string) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, cells, { uStrength: { value: strength } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSpot;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSpot; uniform vec2 uSpots[${MAX_K}]; uniform vec3 uInks[${MAX_K}]; uniform int uCount; uniform float uStrength;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float d1 = 1e9; vec2 s1 = vec2(0.0); vec3 ink = vec3(0.0);
        for (int i = 0; i < ${MAX_K}; i++) {
          if (i >= uCount) break;
          float d = distance(vSpot, uSpots[i]);
          if (d < d1) { d1 = d; s1 = uSpots[i]; ink = uInks[i]; }
        }
        // Distance to the closest border: the line halfway to another centroid.
        float border = 1e9;
        for (int i = 0; i < ${MAX_K}; i++) {
          if (i >= uCount) break;
          vec2 gap = uSpots[i] - s1;
          float len = length(gap);
          if (len > 1e-4) border = min(border, dot((s1 + uSpots[i]) * 0.5 - vSpot, gap / len));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, ink, uStrength);
        // Measured from the position: the distance itself has a crease at the border.
        float px = length(fwidth(vSpot)) * 0.7;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.84, 0.82), (1.0 - smoothstep(px * 0.7, px * 1.6, border)) * 0.6);`,
      );
  };
  material.customProgramCacheKey = () => `cells-${name}`;
}

export const createIslands: CreateScene<IslandState, IslandEvent> = ({ engine, scene, emit }, initial) => {
  scene.add(createFloor(28, 1, -0.62));
  const cells: CellUniforms = {
    uSpots: { value: Array.from({ length: MAX_K }, () => new Vector2()) },
    uInks: { value: categorical.map((c) => new Color(c)) },
    uCount: { value: initial.run.centroids.length },
  };
  const size = EDGE * 2 * S;
  const seaMaterial = new MeshStandardMaterial({ color: "#0d2f3a", roughness: 0.45 });
  paintCells(seaMaterial, cells, 0.17, "sea");
  const sea = new Mesh(new BoxGeometry(size, 0.6, size), seaMaterial);
  sea.position.y = -0.3;
  sea.receiveShadow = true;
  const land = new Terrain({ width: size, depth: size, segments: 120, contour: 0 });
  addContours(land.material, 0.2, hex.text, 0.28);
  paintCells(land.material, cells, 0.3, "land");
  scene.add(sea, land);

  let ground: (x: number, y: number) => number = () => 0;
  const heightFrom = (crowd: number) => (crowd < SHORE ? -0.5 * (1 - crowd / SHORE) : 1.15 * ((crowd - SHORE) / (1 - SHORE)) ** 0.75);
  const surface = (x: number, y: number) => Math.max(ground(x, y), 0);

  // One shape for ordinary points, more for when the real groups are shown.
  const shapes: BufferGeometry[] = [
    new SphereGeometry(0.135, 18, 12),
    new BoxGeometry(0.22, 0.22, 0.22),
    new ConeGeometry(0.16, 0.3, 16),
    new OctahedronGeometry(0.18),
  ];
  const beads = shapes.map((g) => {
    const mesh = new InstancedMesh(g, new MeshStandardMaterial({ roughness: 0.4 }), MAX_POINTS);
    mesh.setColorAt(0, new Color());
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    return mesh;
  });
  scene.add(...beads);

  // Lighthouses: one instanced mesh for each part of the tower.
  const part = (g: BufferGeometry, m: MeshStandardMaterial, tinted: boolean) => {
    const mesh = new InstancedMesh(g, m, MAX_K);
    if (tinted) categorical.forEach((c, i) => mesh.setColorAt(i, new Color(c)));
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  };
  const lamp = glow("#ffffff", 0.9);
  lamp.emissive.set("#ffe9b8");
  const parts = [
    part(new CylinderGeometry(0.42, 0.52, 0.16, 28).translate(0, 0.06, 0), matte("#59696a"), false),
    part(new CylinderGeometry(0.2, 0.32, 1.1, 28).translate(0, 0.68, 0), matte("#f1efe4"), false),
    part(new CylinderGeometry(0.281, 0.311, 0.24, 28).translate(0, 0.42, 0), matte("#ffffff"), true),
    part(new CylinderGeometry(0.237, 0.267, 0.24, 28).translate(0, 0.86, 0), matte("#ffffff"), true),
    part(new CylinderGeometry(0.29, 0.29, 0.06, 28).translate(0, 1.25, 0), matte("#2b3b3e"), false),
    part(new SphereGeometry(0.17, 20, 14).translate(0, LAMP, 0), lamp, false),
    part(new ConeGeometry(0.27, 0.26, 28).translate(0, 1.69, 0), matte("#ffffff"), true),
  ];
  scene.add(...parts);
  const names = NAMES.map((n) => {
    const label = new Label(n, { size: 0.42, bold: true });
    scene.add(label);
    return label;
  });

  const beams = new FatLines(MAX_POINTS, 1.6, hex.text, 0.5);
  const trails = new FatLines(MAX_K * TRAIL * 4, 4);
  const cursor = new Mesh(new RingGeometry(0.2, 0.29, 36).rotateX(-Math.PI / 2), glow(hex.text, 0.8));
  cursor.visible = false;
  scene.add(beams, trails, cursor);

  let state = initial;
  let known: readonly Point[] | null = null;
  let moving = true;
  let jump = true;
  /** Where each lighthouse is drawn, easing towards its centroid. */
  const drawn = Array.from({ length: MAX_K }, () => new Vector2());
  const labels = new Int8Array(MAX_POINTS).fill(NONE);
  const hop = new Float32Array(MAX_POINTS);
  const m = new Matrix4();
  const at = new Vector3();
  const still = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const none = new Vector3(0, 0, 0);
  const ink = new Color();
  const white = new Color("#ffffff");
  const tints = categorical.map((c) => new Color(c).lerp(white, 0.12));
  const grey = new Color(hex.muted);

  const placeBeads = () => {
    const { points, kinds } = state.cloud;
    const used = beads.map(() => 0);
    points.forEach((p, i) => {
      const shape = state.showKinds && kinds[i] > 0 ? Math.min(kinds[i], beads.length - 1) : 0;
      const mesh = beads[shape];
      const n = used[shape]++;
      at.set(p.x * S, surface(p.x, p.y) + 0.12 + Math.sin(hop[i] * Math.PI) * 0.45, p.y * S);
      mesh.setMatrixAt(n, m.compose(at, still, one));
      mesh.setColorAt(n, ink.copy(labels[i] === NONE ? grey : tints[labels[i]]));
    });
    beads.forEach((mesh, i) => {
      mesh.count = used[i];
      mesh.visible = used[i] > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  };
  const placeTowers = () => {
    const k = state.run.centroids.length;
    cells.uCount.value = k;
    for (let i = 0; i < MAX_K; i++) {
      const on = i < k;
      const { x, y } = drawn[i];
      const h = surface(x, y);
      cells.uSpots.value[i].set(x * S, y * S);
      m.compose(at.set(x * S, h, y * S), still, on ? one : none);
      for (const p of parts) p.setMatrixAt(i, m);
      names[i].visible = on;
      names[i].position.set(x * S, h + 2.2, y * S);
    }
    for (const p of parts) p.instanceMatrix.needsUpdate = true;
  };
  const placeBeams = () => {
    const out: Segment[] = [];
    if (state.showBeams)
      state.cloud.points.forEach((p, i) => {
        const l = labels[i];
        if (l === NONE || !drawn[l]) return;
        const c = drawn[l];
        out.push({
          from: [p.x * S, surface(p.x, p.y) + 0.12, p.y * S],
          to: [c.x * S, surface(c.x, c.y) + LAMP, c.y * S],
          color: categorical[l],
        });
      });
    beams.setSegments(out);
  };
  const placeTrails = () => {
    const out: Segment[] = [];
    state.run.trails.forEach((trail, c) => {
      const recent = trail.slice(-TRAIL);
      for (let i = 1; i < recent.length; i++) {
        const [a, b] = [recent[i - 1], recent[i]];
        // Four pieces per move, so the trail follows the ground.
        for (let q = 0; q < 4; q++) {
          const spot = (t: number): [number, number, number] => {
            const [x, y] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
            return [x * S, surface(x, y) + 0.07, y * S];
          };
          out.push({ from: spot(q / 4), to: spot((q + 1) / 4), color: `#${tints[c].getHexString()}` });
        }
      }
    });
    trails.setSegments(out);
  };

  return {
    update(next) {
      const restarted = next.run.steps === 0 && state.run.steps > 0 && next.cloud.points === state.cloud.points;
      state = next;
      const { points } = next.cloud;
      if (points !== known) {
        known = points;
        const crowd = crowding(points);
        ground = (x, y) => heightFrom(crowd(x, y));
        const low = new Color("#7d7455");
        land.shape(
          (x, z) => ground(x / S, z / S),
          (_x, _z, y) => {
            const t = Math.min(Math.max(y / 0.9, 0), 1);
            // Pale sand at the shore, then greener with height.
            const g = [low.r + (0.05 - low.r) * t, low.g + (0.13 - low.g) * t, low.b + (0.1 - low.b) * t];
            const [r, gr, b] = ink.setRGB(g[0], g[1], g[2]).convertLinearToSRGB().toArray();
            return [r * 255, gr * 255, b * 255];
          },
        );
      }
      points.forEach((_, i) => {
        const l = next.run.labels[i];
        if (l !== labels[i] && l !== NONE && !engine.reducedMotion) hop[i] = 1;
        labels[i] = l;
      });
      if (restarted) hop.fill(0);
      cursor.visible = next.cursor !== null;
      if (next.cursor) cursor.position.set(next.cursor.x * S, surface(next.cursor.x, next.cursor.y) + 0.06, next.cursor.y * S);
      placeTrails();
      moving = true;
    },
    frame(dt) {
      if (!moving) return false;
      moving = false;
      const snap = jump || engine.reducedMotion;
      state.run.centroids.forEach((c, i) => {
        const d = drawn[i];
        const k = snap ? 1 : 1 - Math.exp(-7 * dt);
        d.set(d.x + (c.x - d.x) * k, d.y + (c.y - d.y) * k);
        if (Math.hypot(c.x - d.x, c.y - d.y) > 5e-4) moving = true;
        else d.set(c.x, c.y);
      });
      for (let i = 0; i < state.cloud.points.length; i++)
        if (hop[i] > 0) {
          hop[i] = snap ? 0 : Math.max(0, hop[i] - dt * 2.6);
          moving = true;
        }
      jump = false;
      placeTowers();
      placeBeads();
      placeBeams();
      return moving;
    },
    tap(ray) {
      const hit = hitObject(ray, [land, sea]);
      if (hit) emit({ type: "add", at: { x: hit.point.x / S, y: hit.point.z / S } });
    },
  };
};
