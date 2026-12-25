import {
  BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, RingGeometry, SphereGeometry, TorusGeometry,
  type BufferGeometry, type Material,
} from "three";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Segment } from "@/lib/engine/fatlines";
import { Label, Terrain, createFloor, glow, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { RANGE, type Sample } from "@/lib/ml/classifiers";
import { inkOf, landRgb, sampleGrid, surfaceOf, CELLS, type TerrainEvent, type TerrainState } from "./surface";

/** World units per map unit, and the height of full certainty. */
const SCALE = 2;
const TOP = 3;
const LIFT = 0.17;
/** Training can change the model on every frame. The ground follows this often. */
const REDRAW_SECONDS = 1 / 20;
export const MAX_POINTS = 400;

export const createTerrain: CreateScene<TerrainState, TerrainEvent> = ({ scene, emit }, initial) => {
  scene.add(createFloor(24, 1, -0.05));
  const side = RANGE * 2 * SCALE;
  const ground = new Terrain({ width: side, depth: side, segments: CELLS, contour: TOP / 8 });
  // Pushes the ground back a hair, so the boundary stays whole on steep walls.
  Object.assign(ground.material, { polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 6 });
  scene.add(ground);

  const line = new FatLines(3000, 4.5, "#ffffff");
  // Where a hill hides the boundary, a faint copy still shows its course.
  const behind = new FatLines(3000, 3, "#ffffff", 0.2);
  behind.material.depthTest = behind.material.depthWrite = false;
  scene.add(behind, line);

  const many = (geometry: BufferGeometry, material: Material, shadow = true) => {
    const mesh = new InstancedMesh(geometry, material, MAX_POINTS);
    mesh.count = 0;
    mesh.castShadow = shadow;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const circles = many(new SphereGeometry(0.17, 20, 14), glow(inkOf(1), 0.45));
  const squares = many(new BoxGeometry(0.27, 0.27, 0.27), glow(inkOf(0), 0.4));
  // Held-out points are the same shapes, hollow.
  const hollow = (ink: string) => {
    const m = glow(ink, 0.9);
    m.wireframe = true;
    return m;
  };
  const testCircles = many(new SphereGeometry(0.17, 8, 5), hollow(inkOf(1)), false);
  const testSquares = many(new BoxGeometry(0.26, 0.26, 0.26), hollow(inkOf(0)), false);
  const alarms = many(new TorusGeometry(0.31, 0.04, 8, 28).rotateX(Math.PI / 2), glow("#ff7a63", 0.9), false);

  // A ruler at the left corner says what height means.
  const ruler = new Group();
  const post = new Mesh(new CylinderGeometry(0.035, 0.035, TOP, 8), matte(hex.muted));
  post.position.y = TOP / 2;
  ruler.add(post);
  for (const [text, y, ink] of [["Sure: circle", TOP, "#f6c878"], ["Undecided", TOP / 2, hex.text], ["Sure: square", 0, "#a9cdf9"]] as const) {
    const tick = new Mesh(new BoxGeometry(0.3, 0.05, 0.05), matte(hex.text));
    tick.position.y = y;
    const label = new Label(text, { size: 0.38, color: ink });
    label.center.set(1, 0.5);
    label.position.set(-0.3, y, 0);
    ruler.add(tick, label);
  }
  ruler.position.set(-side / 2 - 0.3, 0, side / 2 + 0.2);
  scene.add(ruler);

  const cursor = new Group();
  const beam = new Mesh(new CylinderGeometry(0.03, 0.03, 1.6, 8), glow(hex.text, 0.7));
  beam.position.y = 1.1;
  const ring = new Mesh(new RingGeometry(0.3, 0.37, 32).rotateX(-Math.PI / 2), glow(hex.text, 0.7));
  ring.position.y = 0.08;
  const ghosts = {
    circle: new Mesh(new SphereGeometry(0.17, 16, 10), glow(inkOf(1), 0.8)),
    square: new Mesh(new BoxGeometry(0.27, 0.27, 0.27), glow(inkOf(0), 0.8)),
    erase: new Mesh(new BoxGeometry(0.4, 0.07, 0.07), glow("#ff7a63", 0.9)),
  };
  for (const g of Object.values(ghosts)) g.position.y = 2;
  cursor.add(beam, ring, ...Object.values(ghosts));
  scene.add(cursor);

  let state = initial;
  let drawn: TerrainState | null = null;
  let since = Infinity;
  const place = new Matrix4();

  const put = (points: readonly Sample[], wrong: readonly boolean[], grid: Float32Array, round: InstancedMesh, cube: InstancedMesh, first: number) => {
    let [a, b, bad] = [0, 0, first];
    for (let i = 0; i < Math.min(points.length, MAX_POINTS); i++) {
      const p = points[i];
      place.makeTranslation(p.x * SCALE, sampleGrid(grid, p.x, p.y) * TOP + LIFT, p.y * SCALE);
      if (p.label) round.setMatrixAt(a++, place);
      else cube.setMatrixAt(b++, place);
      if (wrong[i] && bad < MAX_POINTS) alarms.setMatrixAt(bad++, place);
    }
    round.count = a;
    cube.count = b;
    round.instanceMatrix.needsUpdate = cube.instanceMatrix.needsUpdate = true;
    return bad;
  };

  const draw = () => {
    const { grid, boundary } = surfaceOf(state.model);
    if (drawn?.model !== state.model) {
      ground.shape((x, z) => sampleGrid(grid, x / SCALE, z / SCALE) * TOP, (_x, _z, y) => landRgb(y / TOP));
      const y = TOP / 2 + 0.05;
      const segments = boundary.map(([x1, z1, x2, z2]): Segment => ({ from: [x1 * SCALE, y, z1 * SCALE], to: [x2 * SCALE, y, z2 * SCALE] }));
      line.setSegments(segments);
      behind.setSegments(segments);
    }
    const bad = put(state.train, state.wrong, grid, circles, squares, 0);
    alarms.count = put(state.test, state.testWrong, grid, testCircles, testSquares, bad);
    alarms.instanceMatrix.needsUpdate = true;
    cursor.visible = !!state.cursor;
    if (state.cursor) {
      const [x, y] = state.cursor;
      cursor.position.set(x * SCALE, sampleGrid(grid, x, y) * TOP, y * SCALE);
      for (const [name, mesh] of Object.entries(ghosts)) mesh.visible = name === state.tool;
    }
    drawn = state;
    since = 0;
  };

  return {
    update(next) {
      state = next;
      // The first drawing must not wait for a frame.
      if (!drawn) draw();
    },
    frame(dt) {
      since += dt;
      if (drawn !== state && since >= REDRAW_SECONDS) draw();
      return drawn !== state;
    },
    tap(ray) {
      const hit = hitObject(ray, ground);
      if (hit) emit({ type: "plant", x: hit.point.x / SCALE, y: hit.point.z / SCALE });
    },
  };
};
