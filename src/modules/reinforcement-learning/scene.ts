import {
  BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, MathUtils, Matrix4,
  Mesh, OctahedronGeometry, Quaternion, RingGeometry, SRGBColorSpace, Shape, ShapeGeometry, SphereGeometry, Vector3,
  type BufferGeometry, type Material,
} from "three";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Point3 } from "@/lib/engine/fatlines";
import { Label, createFloor, glow, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { MOVES, REWARD } from "@/lib/ml/qlearning";
import { arrowAt, level, tileValue, valueRgb, type MazeEvent, type MazeState } from "./world";

const TILE = 1.2;
const DEEP = 1.1;
const WALL = 1.12;
const LABELS = 5;

export const createMaze: CreateScene<MazeState, MazeEvent> = ({ engine, scene, emit }, initial) => {
  const { columns, rows } = initial.maze;
  const count = columns * rows;
  scene.add(createFloor(24, 1, -0.95));
  const slab = new Mesh(new BoxGeometry(columns * TILE + 0.5, 0.55, rows * TILE + 0.5), matte("#15252b"));
  slab.position.y = -0.62;
  slab.receiveShadow = true;
  scene.add(slab);

  const many = (geometry: BufferGeometry, material: Material, capacity: number) => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const tiles = many(new BoxGeometry(TILE * 0.94, DEEP, TILE * 0.94), matte("#ffffff", { roughness: 0.85 }), count);
  tiles.count = count;
  tiles.castShadow = false;
  const walls = many(new BoxGeometry(TILE, WALL, TILE), matte("#465b62"), count);
  const caps = many(new BoxGeometry(TILE * 0.98, 0.07, TILE * 0.98), matte("#687f84"), count);
  const spikes = many(new ConeGeometry(0.12, 0.42, 8), glow(hex.coral, 0.45), count * 5);
  const gems = many(new OctahedronGeometry(0.34).scale(1, 1.35, 1), glow("#4cd9c4", 0.55), count);
  const smallGems = many(new OctahedronGeometry(0.2).scale(1, 1.35, 1), glow("#4cd9c4", 0.55), count);
  const pointer = new Shape();
  pointer.moveTo(0, 0.34);
  pointer.lineTo(0.24, 0.02);
  pointer.lineTo(0.08, 0.06);
  pointer.lineTo(0.08, -0.3);
  pointer.lineTo(-0.08, -0.3);
  pointer.lineTo(-0.08, 0.06);
  pointer.lineTo(-0.24, 0.02);
  const arrows = many(new ShapeGeometry(pointer).rotateX(-Math.PI / 2), matte("#d7e4df", { side: DoubleSide }), count);
  arrows.castShadow = false;

  const prizes = (text: string, size: number) =>
    Array.from({ length: LABELS }, () => {
      const label = new Label(text, { size, color: "#8ff0df", bold: true });
      label.visible = false;
      scene.add(label);
      return label;
    });
  const bigLabels = prizes(`+${REWARD.goal}`, 0.42);
  const smallLabels = prizes(`+${REWARD.small}`, 0.34);

  const route = new FatLines(count + 1, 5, hex.amber);
  scene.add(route);

  const start = new Group();
  const startRing = new Mesh(new RingGeometry(0.4, 0.5, 40).rotateX(-Math.PI / 2), glow(hex.text, 0.4));
  const startLabel = new Label("Start", { size: 0.26 });
  startLabel.position.set(0, 0.12, 0.62);
  start.add(startRing, startLabel);
  scene.add(start);

  // The explorer: coat, head, hat and a backpack that shows which way they face.
  const explorer = new Group();
  const coat = glow(hex.amber, 0.35);
  const body = new Mesh(new CapsuleGeometry(0.19, 0.26, 6, 16), coat);
  body.position.y = 0.34;
  const head = new Mesh(new SphereGeometry(0.15, 20, 14), matte("#f3d9b1"));
  head.position.y = 0.73;
  const brim = new Mesh(new CylinderGeometry(0.27, 0.27, 0.035, 24), matte("#8a5a1c"));
  brim.position.y = 0.81;
  const crown = new Mesh(new CylinderGeometry(0.13, 0.16, 0.15, 20), matte("#8a5a1c"));
  crown.position.y = 0.89;
  const pack = new Mesh(new BoxGeometry(0.26, 0.3, 0.14), matte("#6b4a24"));
  pack.position.set(0, 0.42, 0.22);
  explorer.add(body, head, brim, crown, pack);
  explorer.traverse((o) => (o.castShadow = true));
  explorer.scale.setScalar(1.2);
  scene.add(explorer);
  const testLabel = new Label("Test run", { size: 0.34, color: "#a9cdf9" });
  testLabel.visible = false;
  scene.add(testLabel);

  const frame = new Group();
  const bar = new BoxGeometry(TILE, 0.07, 0.07);
  const barInk = glow(hex.text, 0.9);
  for (const [x, z, turned] of [[0, 0.5, 0], [0, -0.5, 0], [0.5, 0, 1], [-0.5, 0, 1]]) {
    const edge = new Mesh(bar, barInk);
    edge.position.set(x * TILE, 0, z * TILE);
    edge.rotation.y = (turned * Math.PI) / 2;
    frame.add(edge);
  }
  scene.add(frame);

  let wallCells: number[] = [];
  let at = -1;
  const target = new Vector3();
  let facing = 0;
  let turn = 0;
  const m = new Matrix4();
  const color = new Color();
  const spin = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const pos = new Vector3();
  const upAxis = new Vector3(0, 1, 0);

  const xOf = (cell: number) => ((cell % columns) - (columns - 1) / 2) * TILE;
  const zOf = (cell: number) => (Math.floor(cell / columns) - (rows - 1) / 2) * TILE;
  /** Height of a tile's surface: learned value lifts it, danger sinks it. */
  const topOf = (s: MazeState, cell: number) => {
    const l = level(tileValue(s, cell));
    return l > 0 ? l * 0.75 : l * 0.25;
  };

  return {
    update(next) {
      const { maze } = next;
      const [n, used] = [{ wall: 0, trap: 0, goal: 0, small: 0, arrow: 0 }, { goal: 0, small: 0 }];
      wallCells = [];
      for (let c = 0; c < count; c++) {
        const kind = maze.cells[c];
        const [x, z, y] = [xOf(c), zOf(c), topOf(next, c)];
        tiles.setMatrixAt(c, m.makeTranslation(x, y - DEEP / 2, z));
        const [r, g, b] = kind === "trap" ? [74, 36, 34] : valueRgb(tileValue(next, c));
        tiles.setColorAt(c, color.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace));
        if (kind === "wall") {
          wallCells.push(c);
          walls.setMatrixAt(n.wall, m.makeTranslation(x, WALL / 2, z));
          caps.setMatrixAt(n.wall++, m.makeTranslation(x, WALL + 0.02, z));
        } else if (kind === "trap") {
          for (const [dx, dz] of [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]])
            spikes.setMatrixAt(n.trap++, m.makeTranslation(x + dx, 0.2, z + dz));
        } else if (kind === "goal" || kind === "small") {
          const big = kind === "goal";
          (big ? gems : smallGems).setMatrixAt(n[kind]++, m.makeTranslation(x, big ? 0.5 : 0.35, z));
          const label = (big ? bigLabels : smallLabels)[used[kind]++];
          if (label) label.position.set(x, big ? 1.25 : 0.88, z);
        }
        const a = arrowAt(next, c);
        if (a !== null) {
          spin.setFromAxisAngle(upAxis, (-a * Math.PI) / 2);
          arrows.setMatrixAt(n.arrow++, m.compose(pos.set(x, y + 0.02, z), spin, one));
        }
      }
      walls.count = caps.count = n.wall;
      spikes.count = n.trap;
      gems.count = n.goal;
      smallGems.count = n.small;
      arrows.count = n.arrow;
      for (const mesh of [tiles, walls, caps, spikes, gems, smallGems, arrows]) mesh.instanceMatrix.needsUpdate = true;
      tiles.instanceColor!.needsUpdate = true;
      bigLabels.forEach((l, i) => (l.visible = i < used.goal));
      smallLabels.forEach((l, i) => (l.visible = i < used.small));

      route.setPath(next.path.map((c): Point3 => [xOf(c), topOf(next, c) + 0.09, zOf(c)]));
      start.position.set(xOf(maze.start), topOf(next, maze.start) + 0.04, zOf(maze.start));
      frame.visible = next.cursor !== null;
      if (next.cursor !== null)
        frame.position.set(xOf(next.cursor), maze.cells[next.cursor] === "wall" ? WALL + 0.1 : topOf(next, next.cursor) + 0.06, zOf(next.cursor));

      target.set(xOf(next.at), topOf(next, next.at), zOf(next.at));
      if (next.at !== at) {
        const step = MOVES.findIndex(([dx, dy]) => (at % columns) + dx === next.at % columns && Math.floor(at / columns) + dy === Math.floor(next.at / columns));
        if (step >= 0) facing = (-step * Math.PI) / 2;
        // Anything but a move to the next tile is a new start, not a walk.
        else explorer.position.copy(target);
        at = next.at;
      }
      testLabel.visible = next.testing;
    },
    frame(dt) {
      const k = engine.reducedMotion ? 1 : 1 - Math.exp(-14 * dt);
      explorer.position.lerp(target, k);
      const rest = MathUtils.euclideanModulo(facing - turn + Math.PI, Math.PI * 2) - Math.PI;
      turn += rest * k;
      explorer.rotation.y = turn;
      if (testLabel.visible) testLabel.position.copy(explorer.position).y += 1.45;
      return explorer.position.distanceToSquared(target) > 1e-6 || Math.abs(rest) > 1e-3;
    },
    tap(ray) {
      // Instanced meshes remember their old bounds after their parts move.
      tiles.computeBoundingSphere();
      walls.computeBoundingSphere();
      const hit = hitObject(ray, [tiles, walls]);
      if (hit?.instanceId === undefined) return;
      const cell = hit.object === walls ? wallCells[hit.instanceId] : hit.instanceId;
      emit({ type: "tile", cell });
    },
  };
};
