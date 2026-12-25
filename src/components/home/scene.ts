import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Raycaster,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { modules } from "@/content/modules";
import { hex } from "@/lib/colors";
import { hitObject } from "@/lib/engine/engine";
import { Label, Terrain, addContours, glow, matte } from "@/lib/engine/kit";
import type { CreateScene } from "@/lib/engine/types";
import { LAND, landHeight, landSlope } from "./land";

export interface HomeState {
  /** Share of each module finished, 0 to 1. */
  done: Record<string, number>;
  /** Module the learner is pointing at in the list beside the map. */
  highlight: string | null;
}
export type HomeEvent = { type: "open"; slug: string } | { type: "hover"; slug: string | null };

const part = (g: BufferGeometry, m: Material, x = 0, y = 0, z = 0) => {
  const mesh = new Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

/** Joins the parts that share a material, so a whole model takes a few draw calls instead of dozens. */
function joined(model: Group): Group {
  const parts = new Map<Material, BufferGeometry[]>();
  for (const mesh of model.children as Mesh<BufferGeometry, Material>[]) {
    mesh.updateMatrix();
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrix);
    mesh.geometry.dispose();
    parts.set(mesh.material, [...(parts.get(mesh.material) ?? []), g]);
  }
  const out = new Group();
  for (const [material, list] of parts) {
    out.add(part(mergeGeometries(list), material));
    list.forEach((g) => g.dispose());
  }
  return out;
}

/** A small model for each place, made only from simple shapes. */
function landmark(slug: string): Group {
  const g = new Group();
  const stone = matte("#cfd8cf");
  const dark = matte("#3a545b");
  const amber = glow(hex.amber, 0.7);
  const teal = glow(hex.teal, 0.4);
  const add = (...items: Object3D[]) => g.add(...items);
  switch (slug) {
    case "gradient-descent": {
      const bowl = new SphereGeometry(0.95, 28, 14, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44);
      const shell = new MeshStandardMaterial({ color: "#4d8a72", roughness: 0.9, side: 2 });
      addContours(shell, 0.12);
      add(part(bowl, shell, 0, 0.95), part(new SphereGeometry(0.17, 20, 14), amber, 0.42, 0.33));
      break;
    }
    case "neural-network":
      for (let i = 0; i < 4; i++) {
        const z = 0.75 - i * 0.5;
        add(part(new BoxGeometry(0.12, 0.9, 0.12), stone, -0.5, 0.45, z), part(new BoxGeometry(0.12, 0.9, 0.12), stone, 0.5, 0.45, z));
        for (const side of [-1, 1]) {
          const beam = part(new BoxGeometry(0.12, 0.8, 0.12), stone, side * 0.26, 1.18, z);
          beam.rotation.z = side * 0.72;
          add(beam);
        }
        add(part(new SphereGeometry(0.09, 14, 10), amber, 0, 1.5, z));
      }
      break;
    case "federated-learning":
      add(part(new CylinderGeometry(0.42, 0.5, 0.5, 6), stone, 0, 0.25), part(new SphereGeometry(0.17, 18, 12), amber, 0, 0.72));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        add(part(new CylinderGeometry(0.17, 0.22, 0.26, 6), teal, Math.cos(a) * 1.02, 0.13, Math.sin(a) * 1.02));
      }
      break;
    case "attention": {
      const dome = part(new SphereGeometry(0.58, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), stone, 0, 0.5);
      const scope = part(new CylinderGeometry(0.11, 0.15, 1.05, 16), amber, 0.3, 1.12);
      scope.rotation.z = -0.75;
      add(part(new CylinderGeometry(0.62, 0.66, 0.5, 24), dark, 0, 0.25), dome, scope);
      break;
    }
    case "overfitting":
      [0.35, 0.75, 0.5, 1.1, 0.65].forEach((h, i) => {
        const x = -0.8 + i * 0.4;
        const z = i % 2 ? 0.2 : -0.15;
        add(part(new CylinderGeometry(0.025, 0.035, h, 6), teal, x, h / 2, z), part(new IcosahedronGeometry(0.15, 1), i === 3 ? glow(hex.coral, 0.4) : amber, x, h + 0.08, z));
      });
      break;
    case "clustering":
      [[-0.55, 0.3], [0.5, 0.45], [0.05, -0.55]].forEach(([x, z], i) => {
        const inks = [hex.amber, hex.blue, hex.teal];
        const paint = matte(inks[i]);
        add(part(new CylinderGeometry(0.07, 0.12, 0.8, 12), stone, x, 0.4, z), part(new SphereGeometry(0.13, 16, 10), glow(inks[i], 0.8), x, 0.88, z));
        for (let k = 0; k < 5; k++)
          add(part(new SphereGeometry(0.06, 8, 6), paint, x + Math.cos(k * 2.4) * 0.28, 0.06, z + Math.sin(k * 2.4) * 0.28));
      });
      break;
    case "decision-boundary": {
      const hill = part(new ConeGeometry(0.85, 0.95, 40, 8), matte(hex.dataAmber), -0.3, 0.45);
      addContours(hill.material as MeshStandardMaterial, 0.15);
      const blue = matte(hex.blue);
      const wall = part(new BoxGeometry(0.05, 0.7, 1.7), new MeshStandardMaterial({ color: hex.text, transparent: true, opacity: 0.5 }), 0.62, 0.35);
      add(hill, wall, part(new SphereGeometry(0.1, 12, 8), blue, 0.95, 0.1, 0.35), part(new SphereGeometry(0.1, 12, 8), blue, 1, 0.1, -0.3));
      break;
    }
    case "reinforcement-learning": {
      const walls: [number, number, number, number][] = [
        [0, -0.8, 1.7, 0.1], [0, 0.8, 1.7, 0.1], [-0.8, 0, 0.1, 1.7], [0.8, 0.25, 0.1, 1.1], [-0.25, -0.3, 0.1, 1], [0.3, 0.3, 0.1, 1],
      ];
      for (const [x, z, w, d] of walls) add(part(new BoxGeometry(w, 0.42, d), dark, x, 0.21, z));
      add(part(new IcosahedronGeometry(0.15, 0), amber, 0.55, 0.3, 0.45), part(new BoxGeometry(0.2, 0.2, 0.2), teal, -0.55, 0.1, -0.5));
      break;
    }
  }
  return joined(g);
}

export const createHomeScene: CreateScene<HomeState, HomeEvent> = ({ engine, scene, emit }) => {
  const land = new Terrain({ width: LAND.width, depth: LAND.depth, segments: 180, contour: 0.18 });
  land.shape(landHeight);
  scene.add(land);

  const sea = new Mesh(
    new CircleGeometry(60, 64),
    new MeshStandardMaterial({ color: "#0f2a32", roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.93 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.receiveShadow = true;
  scene.add(sea);

  const places = modules.map((m) => {
    const group = new Group();
    const [x, z] = m.at;
    group.position.set(x, landHeight(x, z), z);
    const model = landmark(m.slug);
    const ring = part(new TorusGeometry(1.35, 0.035, 8, 64), glow(hex.amber, 0.5), 0, 0.05);
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = false;
    const label = new Label(`${m.number}  ${m.concept}`, { size: 0.42, bold: true });
    label.position.y = 2.35;
    // A generous invisible target, so small screens can still hit it.
    const target = new Mesh(new CylinderGeometry(1.4, 1.4, 2.6, 10), new MeshStandardMaterial({ visible: false }));
    target.position.y = 1.2;
    target.userData.slug = m.slug;
    group.add(model, ring, label, target);
    scene.add(group);
    return { slug: m.slug, group, model, ring, label, target, lift: 0 };
  });

  // The suggested route, walked in the order of the modules.
  const route = new CatmullRomCurve3(
    modules.flatMap((m, i) => {
      const next = modules[i + 1];
      const here = [new Vector3(m.at[0], 0, m.at[1])];
      return next ? [...here, new Vector3((m.at[0] + next.at[0]) / 2, 0, (m.at[1] + next.at[1]) / 2)] : here;
    }),
  );
  const path = new CatmullRomCurve3(
    route.getSpacedPoints(140).map((p) => new Vector3(p.x, Math.max(landHeight(p.x, p.z), 0.02) + 0.07, p.z)),
  );
  scene.add(new Mesh(new TubeGeometry(path, 420, 0.03, 5), glow(hex.amber, 0.35)));

  // Tap open land and a ball rolls down by real gradient descent on the map's height.
  const ball = part(new SphereGeometry(0.2, 24, 16), glow(hex.amber, 0.9));
  ball.visible = false;
  scene.add(ball);
  const roll = { x: 0, z: 0, vx: 0, vz: 0, left: 0 };

  let hovered: string | null = null;
  let state: HomeState | null = null;
  const placeAt = (ray: Raycaster) =>
    (hitObject(ray, places.map((p) => p.target))?.object.userData.slug as string | undefined) ?? null;

  return {
    update(next) {
      state = next;
      for (const p of places) {
        const full = (next.done[p.slug] ?? 0) >= 0.999;
        const ink = full ? hex.teal : hex.amber;
        const m = p.ring.material as MeshStandardMaterial;
        m.color.set(ink);
        m.emissive.set(ink);
      }
    },
    frame(dt, time) {
      let moving = false;
      for (const p of places) {
        const on = p.slug === hovered || p.slug === state?.highlight;
        const to = on ? 1 : 0;
        p.lift += (to - p.lift) * (engine.reducedMotion ? 1 : Math.min(1, dt * 9));
        if (Math.abs(to - p.lift) > 0.002) moving = true;
        p.model.scale.setScalar(1 + p.lift * 0.18);
        p.ring.scale.setScalar(1 + p.lift * 0.12);
        (p.ring.material as MeshStandardMaterial).emissiveIntensity = 0.45 + p.lift * 1.1;
      }
      if (roll.left > 0) {
        moving = true;
        roll.left -= dt;
        const [sx, sz] = landSlope(roll.x, roll.z);
        const keep = Math.pow(0.12, dt);
        roll.vx = roll.vx * keep - sx * dt * 5;
        roll.vz = roll.vz * keep - sz * dt * 5;
        roll.x += roll.vx * dt;
        roll.z += roll.vz * dt;
        const y = landHeight(roll.x, roll.z);
        ball.position.set(roll.x, Math.max(y, 0) + 0.18, roll.z);
        if (y < -0.15) roll.left = 0;
        ball.visible = roll.left > 0;
      }
      return moving || time < 0.5;
    },
    tap(ray) {
      const slug = placeAt(ray);
      if (slug) return emit({ type: "open", slug });
      const spot = hitObject(ray, land);
      if (spot && spot.point.y > 0) Object.assign(roll, { x: spot.point.x, z: spot.point.z, vx: 0, vz: 0, left: 14 });
    },
    hover(ray) {
      const slug = ray ? placeAt(ray) : null;
      if (slug === hovered) return;
      hovered = slug;
      engine.renderer.domElement.style.cursor = slug ? "pointer" : "";
      emit({ type: "hover", slug });
    },
  };
};
