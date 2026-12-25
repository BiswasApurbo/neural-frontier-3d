"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import type { CameraSetup, Engine } from "@/lib/engine/engine";
import type { CreateScene, Draw2D, SceneView, Tap2D } from "@/lib/engine/types";
import { useHydrated, useReducedMotion } from "@/lib/state/hooks";
import { actions, useAppState, type QualitySetting } from "@/lib/state/store";

declare global {
  interface Window {
    /** Live renderer numbers, read by the measuring scripts in /scripts. */
    __nf3d?: { stats: Engine["stats"]; engine: Engine };
  }
}

export interface ViewportProps<S, E> {
  state: S;
  /** Loads the 3D scene. It arrives separately, so the page and the flat view never wait for three.js. */
  create3D: () => Promise<CreateScene<S, E>>;
  draw2D: Draw2D<S>;
  tap2D?: Tap2D<S, E>;
  onEvent?: (event: E) => void;
  camera: CameraSetup;
  /** Says what the picture shows, for people who cannot see it. */
  label: string;
  /** The page scrolls behind this view, so leave the wheel and swipes to it. */
  pageScroll?: boolean;
  /** Extra keys while the view has focus. Return true when handled. */
  onKey?: (e: KeyboardEvent) => boolean;
  /** Short line describing this scene's own keys. */
  keyHelp?: string;
}

function urlQuality(): QualitySetting | null {
  const v = new URLSearchParams(window.location.search).get("view");
  return v === "2d" || v === "high" || v === "low" ? v : null;
}

export function Viewport<S, E = never>(props: ViewportProps<S, E>) {
  const hydrated = useHydrated();
  const saved = useAppState((s) => s.settings.quality);
  const showFps = useAppState((s) => s.settings.showFps);
  const [failure, setFailure] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const engine = useRef<Engine | null>(null);
  const quality = hydrated ? (urlQuality() ?? saved) : saved;
  const flat = quality === "2d" || failure !== null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target !== e.currentTarget) return;
    if (props.onKey?.(e)) {
      e.preventDefault();
      return;
    }
    const cam = engine.current;
    if (!cam) return;
    const turn = 0.12;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => cam.orbit(-turn, 0),
      ArrowRight: () => cam.orbit(turn, 0),
      ArrowUp: () => cam.orbit(0, -turn),
      ArrowDown: () => cam.orbit(0, turn),
      "+": () => cam.orbit(0, 0, 0.88),
      "=": () => cam.orbit(0, 0, 0.88),
      "-": () => cam.orbit(0, 0, 1.14),
      "0": () => cam.resetView(),
    };
    if (moves[e.key]) {
      e.preventDefault();
      moves[e.key]();
    }
  };

  return (
    <div className="absolute inset-0">
      <div
        tabIndex={0}
        role="application"
        aria-label={props.label}
        aria-describedby="viewport-keys"
        onKeyDown={onKeyDown}
        className="absolute inset-0 -outline-offset-2"
        data-testid="viewport"
        data-mode={hydrated ? (flat ? "2d" : "3d") : "loading"}
      >
        {hydrated &&
          (flat ? (
            <FlatView {...props} />
          ) : (
            <SolidView
              key={quality}
              {...props}
              quality={quality}
              engineRef={engine}
              onFail={setFailure}
              onSlow={() => setSlow(true)}
            />
          ))}
      </div>
      <p id="viewport-keys" className="sr-only">
        {flat ? "" : "Arrow keys turn the camera, plus and minus zoom, zero resets the view. "}
        {props.keyHelp}
      </p>

      <div className="absolute bottom-3 left-3 flex gap-1.5">
        {!flat && (
          <>
            <ViewButton label="Zoom in" onClick={() => engine.current?.orbit(0, 0, 0.8)}>
              +
            </ViewButton>
            <ViewButton label="Zoom out" onClick={() => engine.current?.orbit(0, 0, 1.25)}>
              −
            </ViewButton>
            <ViewButton label="Reset view of the camera" onClick={() => engine.current?.resetView()}>
              Reset view
            </ViewButton>
          </>
        )}
        {failure === null && (
          <ViewButton
            label={flat ? "3D view: switch to it" : "2D view: switch to the flat picture"}
            onClick={() => {
              setSlow(false);
              actions.setSettings({ quality: flat ? "auto" : "2d" });
            }}
          >
            {flat ? "3D view" : "2D view"}
          </ViewButton>
        )}
      </div>

      {showFps && !flat && <FpsMeter engineRef={engine} />}
      {(failure || (slow && !flat)) && (
        <div
          role="status"
          className="absolute inset-x-3 top-14 mx-auto max-w-md rounded-lg border border-line bg-surface p-3 text-sm sm:top-3"
        >
          {failure ? (
            <p>{failure} You are seeing the flat view. It runs the same algorithm.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 basis-48">3D is running slowly on this device.</p>
              <button
                type="button"
                className="rounded-md bg-amber px-3 py-1.5 font-semibold text-amber-ink"
                onClick={() => {
                  setSlow(false);
                  actions.setSettings({ quality: "2d" });
                }}
              >
                Use 2D view
              </button>
              <button type="button" className="px-2 py-1.5 underline" onClick={() => setSlow(false)}>
                Keep 3D
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ViewButton(props: { label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      className="h-9 min-w-9 rounded-md border border-line bg-surface/90 px-2.5 text-sm text-muted hover:border-line-strong hover:text-text"
    >
      {props.children}
    </button>
  );
}

function FpsMeter({ engineRef }: { engineRef: React.RefObject<Engine | null> }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const id = setInterval(() => {
      const s = engineRef.current?.stats;
      if (s) setText(`${s.fps.toFixed(0)} fps, ${s.cpuMs.toFixed(1)} ms, ${s.drawCalls} draws, quality ${4 - s.tier}/4`);
    }, 500);
    return () => clearInterval(id);
  }, [engineRef]);
  return (
    <p className="tnum absolute bottom-3 right-3 rounded bg-surface/90 px-2 py-1 text-xs text-muted">{text}</p>
  );
}

interface SolidProps<S, E> extends ViewportProps<S, E> {
  quality: QualitySetting;
  engineRef: React.RefObject<Engine | null>;
  onFail: (reason: string) => void;
  onSlow: () => void;
}

function SolidView<S, E>({ quality, engineRef, onFail, onSlow, ...props }: SolidProps<S, E>) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<SceneView<S> | null>(null);
  const reducedMotion = useReducedMotion();
  const emit = useEffectEvent((e: E) => props.onEvent?.(e));
  const fail = useEffectEvent(onFail);
  const slow = useEffectEvent(onSlow);

  const [loading, setLoading] = useState(true);

  const load = useEffectEvent(() => Promise.all([import("@/lib/engine/engine"), props.create3D()]));
  const build = useEffectEvent((el: HTMLElement, [{ Engine: Create }, create]: Awaited<ReturnType<typeof load>>) => {
    let scene: SceneView<S> | null = null;
    let engine: Engine;
    try {
      engine = new Create({
        host: el,
        camera: props.camera,
        pageScroll: props.pageScroll,
        adaptive: quality === "auto",
        tier: quality === "low" ? 3 : 0,
        reducedMotion,
        onFrame: (dt, time) => scene?.frame?.(dt, time),
        onTap: (ray) => {
          scene?.tap?.(ray);
          engine.invalidate();
        },
        onHover: (ray) => {
          scene?.hover?.(ray);
          engine.invalidate();
        },
        onStruggling: () => slow(),
        onLost: () => fail("The graphics system stopped responding."),
      });
    } catch {
      fail("This browser could not start 3D graphics.");
      return null;
    }
    scene = create({ engine, scene: engine.scene, emit: (e) => emit(e) }, props.state);
    scene.update(props.state);
    view.current = scene;
    engineRef.current = engine;
    window.__nf3d = { stats: engine.stats, engine };
    return engine;
  });

  useEffect(() => {
    let engine: Engine | null = null;
    let gone = false;
    load().then(
      (parts) => {
        if (gone || !host.current) return;
        engine = build(host.current, parts);
        setLoading(false);
      },
      () => {
        if (!gone) fail("The 3D scene could not be downloaded.");
      },
    );
    return () => {
      gone = true;
      view.current = null;
      engineRef.current = null;
      if (engine && window.__nf3d?.engine === engine) delete window.__nf3d;
      engine?.dispose();
    };
  }, [engineRef]);

  useEffect(() => {
    view.current?.update(props.state);
    engineRef.current?.invalidate();
  }, [engineRef, props.state]);

  useEffect(() => {
    engineRef.current?.setReducedMotion(reducedMotion);
  }, [engineRef, reducedMotion]);

  return (
    <>
      <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {loading && (
        <p className="absolute inset-0 grid place-items-center text-sm text-muted">Loading the scene</p>
      )}
    </>
  );
}

function FlatView<S, E>({ state, draw2D, tap2D, onEvent }: ViewportProps<S, E>) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useEffectEvent(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = `13px ${getComputedStyle(document.body).fontFamily}`;
    draw2D(g, { w, h }, state);
  });
  useEffect(() => draw(), [state]);
  useEffect(() => {
    const watch = new ResizeObserver(() => draw());
    if (ref.current) watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
      onClick={(e) => {
        if (!tap2D || !onEvent) return;
        const r = e.currentTarget.getBoundingClientRect();
        const event = tap2D(e.clientX - r.left, e.clientY - r.top, { w: r.width, h: r.height }, state);
        if (event !== null) onEvent(event);
      }}
    />
  );
}
