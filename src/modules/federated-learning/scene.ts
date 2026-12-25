import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  RingGeometry,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type BufferGeometry,
} from "three";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { FatLines, type Segment } from "@/lib/engine/fatlines";
import { Label, createFloor, glow, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { distance, type Federation, type Weights } from "@/lib/ml/federated";
import { MAP_REACH, islandSign, kindColor, modelMap, percent, ringPlaces, type ArchipelagoEvent, type ArchipelagoState } from "./shared";

const MOST = 10;
const RING = { a: 8, b: 5.2 };
const HOME_SIZE = 2;
const TOP = 0.42;

/** An uneven coastline around the unit disc. */
function coast(seed: number, scale: number): Shape {
  const s = new Shape();
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const r = scale * (1 + 0.045 * Math.sin(3 * t + seed) + 0.03 * Math.sin(5 * t + seed * 2.3));
    if (i) s.lineTo(r * Math.cos(t), r * Math.sin(t));
    else s.moveTo(r * Math.cos(t), r * Math.sin(t));
  }
  return s;
}

/** A round picture of one model. The same texture is ground on an island and cargo on a boat. */
class ModelPicture {
  private readonly canvas = document.createElement("canvas");
  readonly texture: CanvasTexture;
  private shown: Weights | null = null;

  constructor() {
    this.canvas.width = this.canvas.height = 44;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
  }
  show(w: Weights) {
    if (w === this.shown) return;
    this.shown = w;
    this.canvas.getContext("2d")!.drawImage(modelMap(w), 0, 0);
    this.texture.needsUpdate = true;
  }
}

function land(seed: number, picture: ModelPicture): { group: Group; ground: Mesh } {
  const group = new Group();
  const shallow = new Mesh(new ShapeGeometry(coast(seed, 1.34)), new MeshBasicMaterial({ color: "#2f8c8c", transparent: true, opacity: 0.22, depthWrite: false }));
  shallow.rotation.x = -Math.PI / 2;
  shallow.position.y = 0.02;
  const sand = new Mesh(
    new ExtrudeGeometry(coast(seed, 1.03), { depth: 0.2, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.08, bevelSegments: 3 }),
    matte("#c9b184"),
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = 0.06;
  sand.receiveShadow = true;
  const flat = new ShapeGeometry(coast(seed, 1));
  const pos = flat.attributes.position;
  const uv = flat.attributes.uv as BufferAttribute;
  // North is up in the picture, and the picture spans the reach of the map.
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) / MAP_REACH + 1) / 2, (pos.getY(i) / MAP_REACH + 1) / 2);
  const ground = new Mesh(flat, new MeshStandardMaterial({ map: picture.texture, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = TOP - 0.06;
  ground.receiveShadow = true;
  group.add(shallow, sand, ground);
  return { group, ground };
}

function discMask(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(32, 32, 29, 0, Math.PI * 2);
  g.fill();
  return new CanvasTexture(c);
}

export const createArchipelago: CreateScene<ArchipelagoState, ArchipelagoEvent> = ({ engine, scene, emit }) => {
  const sea = new Mesh(new RingGeometry(0.01, 24, 64, 12), new MeshBasicMaterial({ vertexColors: true }));
  const seaPos = sea.geometry.attributes.position;
  const tint = new Float32Array(seaPos.count * 3);
  const [deep, rim] = [new Color("#123842"), new Color(hex.ink)];
  for (let i = 0; i < seaPos.count; i++) {
    const t = Math.min(Math.hypot(seaPos.getX(i), seaPos.getY(i)) / 22, 1);
    deep.clone().lerp(rim, t * t * (3 - 2 * t)).toArray(tint, i * 3);
  }
  sea.geometry.setAttribute("color", new BufferAttribute(tint, 3));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.03;
  scene.add(sea, createFloor(22, 1, 0));

  // The server island, with a lighthouse that marks it as the meeting point.
  const homePicture = new ModelPicture();
  const home = land(1.3, homePicture);
  home.group.scale.set(HOME_SIZE, 1, HOME_SIZE);
  const tower = new Group();
  const wall = new Mesh(new CylinderGeometry(0.17, 0.27, 1.3, 20), matte(hex.text));
  wall.position.y = 0.65;
  const band = new Mesh(new CylinderGeometry(0.222, 0.25, 0.28, 20), matte(hex.coral));
  band.position.y = 0.42;
  const lamp = new Mesh(new SphereGeometry(0.17, 20, 14), glow(hex.amber, 1.4));
  lamp.position.y = 1.44;
  const roof = new Mesh(new ConeGeometry(0.25, 0.24, 20), matte(hex.surface));
  roof.position.y = 1.68;
  for (const m of [wall, band, roof]) m.castShadow = true;
  tower.add(wall, band, lamp, roof);
  tower.position.set(0, TOP - 0.06, 0);
  const homeSign = new Label("Shared model", { size: 0.46, bold: true, color: "#ffd27d" });
  homeSign.position.set(0, 0.7, HOME_SIZE * 0.78);
  scene.add(home.group, tower, homeSign);

  const pulse = new Mesh(new RingGeometry(0.96, 1, 72), new MeshBasicMaterial({ color: hex.amber, transparent: true, depthWrite: false }));
  pulse.rotation.x = -Math.PI / 2;
  pulse.position.y = 0.05;
  pulse.visible = false;
  const chosen = new Mesh(new RingGeometry(1.16, 1.24, 72), new MeshBasicMaterial({ color: hex.amber }));
  chosen.rotation.x = -Math.PI / 2;
  chosen.position.y = 0.06;
  scene.add(pulse, chosen);

  const mask = discMask();
  const hullShape = new Shape();
  hullShape.moveTo(-0.34, -0.16);
  hullShape.lineTo(0.14, -0.16);
  hullShape.quadraticCurveTo(0.34, -0.1, 0.46, 0);
  hullShape.quadraticCurveTo(0.34, 0.1, 0.14, 0.16);
  hullShape.lineTo(-0.34, 0.16);
  const hull = new ExtrudeGeometry(hullShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  hull.rotateX(-Math.PI / 2);
  const poleShape = new CylinderGeometry(0.028, 0.028, 1, 8);
  poleShape.translate(0, 0.5, 0);
  const knobShape = new SphereGeometry(0.09, 16, 12);

  const spots = Array.from({ length: MOST }, (_, i) => {
    const picture = new ModelPicture();
    const isle = land(i * 1.7 + 0.4, picture);
    const sign = new Label("", { size: 0.36 });
    // The pole is as tall as the island's distance from the shared model.
    const pole = new Mesh(poleShape, matte(hex.text));
    const knob = new Mesh(knobShape, glow(hex.text, 0.4));
    const boat = new Group();
    const body = new Mesh(hull, matte("#efe6d2"));
    body.castShadow = true;
    const cargo = new Sprite(new SpriteMaterial({ map: picture.texture, alphaMap: mask, transparent: true, fog: false }));
    cargo.position.y = 0.98;
    body.scale.setScalar(1.35);
    boat.add(body, cargo);
    scene.add(isle.group, sign, pole, knob, boat);
    return { picture, isle, sign, pole, knob, boat, cargo, x: 0, z: 0, size: 1, height: 0 };
  });

  const marks: BufferGeometry[] = [new SphereGeometry(0.052, 12, 8), new BoxGeometry(0.082, 0.082, 0.082), new ConeGeometry(0.06, 0.12, 12), new OctahedronGeometry(0.066)];
  const shells = marks.map((shape, k) => {
    const mesh = new InstancedMesh(shape, glow(kindColor[k], 0.45), 400);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const routes = new FatLines(MOST * 12, 1.6, hex.lineStrong, 0.55);
  scene.add(routes);

  let world: Federation["islands"] | null = null;
  let state: ArchipelagoState | null = null;
  let t = 1;

  const settleWorld = (fed: Federation) => {
    world = fed.islands;
    const n = world.length;
    const places = ringPlaces(n, RING.a, RING.b);
    const gap = n > 1 ? Math.min(...places.map((p, i) => Math.hypot(p.x - places[(i + 1) % n].x, p.y - places[(i + 1) % n].y))) : 9;
    const size = Math.min(2.15, gap * 0.43);
    const used = shells.map(() => 0);
    const m = new Matrix4();
    const lines: Segment[] = [];
    spots.forEach((s, i) => {
      const on = i < n;
      for (const o of [s.isle.group, s.sign, s.pole, s.knob]) o.visible = on;
      if (!on) return;
      s.x = places[i].x;
      s.z = places[i].y;
      s.size = size;
      s.isle.group.position.set(s.x, 0, s.z);
      s.isle.group.scale.set(size, 1, size);
      s.sign.position.set(s.x, 1.25, s.z - size * 0.75);
      s.pole.position.set(s.x + size * 0.96, 0.3, s.z);
      s.knob.position.set(s.x + size * 0.96, 0.3, s.z);
      for (const p of fed.islands[i]) {
        const big = 0.75 + size * 0.5;
        m.makeScale(big, big, big);
        // Data y points north, which is away from the camera.
        m.setPosition(s.x + p.x * size, TOP + 0.01, s.z - p.y * size);
        shells[p.label].setMatrixAt(used[p.label]++, m);
      }
      const far = Math.hypot(s.x, s.z);
      const [from, to] = [HOME_SIZE * 1.2, far - size * 1.2];
      const dashes = 9;
      for (let k = 0; k < dashes; k++) {
        const d = [k, k + 0.45].map((q) => (from + ((to - from) * q) / dashes) / far);
        lines.push({ from: [s.x * d[0], 0.03, s.z * d[0]], to: [s.x * d[1], 0.03, s.z * d[1]] });
      }
    });
    shells.forEach((mesh, k) => {
      mesh.count = used[k];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = used[k] > 0;
    });
    routes.setSegments(lines);
  };

  /** Places boats, maps and poles for the current phase, `t` of the way through it. */
  const pose = () => {
    if (!state) return;
    const { fed } = state;
    const ease = t * t * (3 - 2 * t);
    const n = fed.islands.length;
    // The server's map changes only when the averaging is done.
    if (fed.phase !== "averaged" || t > 0.35) homePicture.show(fed.global);
    pulse.visible = fed.phase === "averaged" && t < 1;
    pulse.scale.setScalar(HOME_SIZE * (1.1 + ease * 0.9));
    (pulse.material as MeshBasicMaterial).opacity = 1 - ease;
    const mean = 1 / n;
    spots.forEach((s, i) => {
      const model = fed.models[i];
      const sailing = i < n && !!model && (fed.phase === "sent" || fed.phase === "trained" || fed.phase === "uploaded");
      s.boat.visible = sailing;
      if (i >= n) return;
      let height = 0;
      if (!model) s.picture.show(fed.global);
      else if (fed.phase === "sent") {
        if (t >= 1) s.picture.show(fed.global);
      } else {
        const last = model.trail.length - 1;
        // During training, show the real model after each local epoch.
        const at = fed.phase === "trained" ? Math.round(ease * Math.min(last, 6)) / Math.max(Math.min(last, 6), 1) : 1;
        const now = model.trail[Math.round(at * last)];
        s.picture.show(now);
        height = at === 1 ? model.drift : distance(now, model.trail[0]);
      }
      s.height = Math.min(height, 6) * 0.55;
      s.pole.visible = s.knob.visible = s.height > 0.02;
      s.pole.scale.y = Math.max(s.height, 0.001);
      s.knob.position.y = 0.3 + s.height;
      if (!sailing) return;

      const far = Math.hypot(s.x, s.z);
      const [near, dock] = [HOME_SIZE * 1.28 / far, 1 - (s.size * 1.3) / far];
      const lost = fed.phase === "uploaded" && model?.delivered === false;
      let along = dock;
      if (fed.phase === "sent") along = near + (dock - near) * ease;
      if (fed.phase === "uploaded") along = lost ? dock + (near - dock) * Math.min(ease * 1.1, 0.5) : dock + (near - dock) * ease;
      s.boat.position.set(s.x * along, 0.03, s.z * along);
      const out = Math.atan2(-s.z, s.x);
      s.boat.rotation.y = fed.phase === "uploaded" ? out + Math.PI : out;
      const map = fed.phase === "sent" ? homePicture.texture : s.picture.texture;
      if (s.cargo.material.map !== map) s.cargo.material.map = map;
      const size = fed.phase === "uploaded" ? Math.sqrt(fed.islands[i].length / 400 / mean) : 1;
      s.cargo.scale.setScalar(0.92 * Math.min(Math.max(size, 0.45), 1.5));
      // A lost boat tips over and goes down with its cargo.
      const sink = lost ? Math.max(0, (t - 0.55) / 0.45) : 0;
      s.boat.rotation.z = sink * 0.9;
      s.boat.position.y -= sink * 0.22;
      s.cargo.material.opacity = 1 - sink * 0.75;
      s.cargo.material.color.set(sink > 0.3 ? "#8a8a8a" : "#ffffff");
    });
  };

  return {
    update(next) {
      const { fed, selected } = next;
      const before = state?.fed;
      if (fed.islands !== world) settleWorld(fed);
      if (before !== fed) {
        const forward = before && before.islands === fed.islands && fed.phase !== "ready";
        t = forward && !engine.reducedMotion ? 0 : 1;
        spots.forEach((s, i) => {
          if (i >= fed.islands.length) return;
          const sign = islandSign(fed, i);
          s.sign.setText(sign.text, sign.bad ? "#ff8d78" : hex.text);
        });
        const latest = fed.history[fed.history.length - 1];
        homeSign.setText(`Shared model: ${percent(latest.accuracy)} right`);
      }
      state = next;
      const spot = selected >= 0 && selected < fed.islands.length ? spots[selected] : null;
      chosen.position.set(spot?.x ?? 0, 0.06, spot?.z ?? 0);
      chosen.scale.setScalar(spot?.size ?? HOME_SIZE);
      pose();
    },
    frame(dt) {
      if (t >= 1 || !state) return false;
      t = engine.reducedMotion ? 1 : Math.min(1, t + dt / Math.max(state.pace, 0.05));
      pose();
      return t < 1;
    },
    tap(ray) {
      const n = state?.fed.islands.length ?? 0;
      const grounds = [home.group, ...spots.slice(0, n).map((s) => s.isle.group)];
      const hit = hitObject(ray, grounds);
      if (hit) emit({ type: "select", island: grounds.findIndex((g) => g === hit.object.parent) - 1 });
    },
  };
};
