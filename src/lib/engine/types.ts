import type { Raycaster, Scene } from "three";
import type { Engine } from "./engine";

/** What a 3D scene receives when it is built. */
export interface SceneContext<E> {
  engine: Engine;
  scene: Scene;
  /** Reports something the learner did inside the scene, such as tapping the ground. */
  emit: (event: E) => void;
}

/** A 3D view of a module's state. It draws the algorithm; it never runs it. */
export interface SceneView<S> {
  /** Called when the state changes. */
  update(state: S): void;
  /** Called every frame. Return true while something is still moving. */
  frame?(dt: number, time: number): boolean | void;
  tap?(ray: Raycaster): void;
  hover?(ray: Raycaster | null): void;
}

export type CreateScene<S, E = never> = (ctx: SceneContext<E>, initial: S) => SceneView<S>;

/** Draws the same state flat, for weak devices or anyone who prefers it. */
export type Draw2D<S> = (g: CanvasRenderingContext2D, size: { w: number; h: number }, state: S) => void;

/** Turns a tap on the flat view into the same event the 3D scene would emit. */
export type Tap2D<S, E> = (x: number, y: number, size: { w: number; h: number }, state: S) => E | null;
