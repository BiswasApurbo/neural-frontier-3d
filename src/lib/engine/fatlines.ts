import { Color, type InterleavedBufferAttribute } from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

export type Point3 = readonly [number, number, number];
export interface Segment {
  from: Point3;
  to: Point3;
  color?: string;
}

/**
 * Line segments with a real pixel width (WebGL draws plain lines one pixel
 * wide). Memory is allocated once for `capacity` segments and then reused.
 */
export class FatLines extends LineSegments2 {
  private readonly capacity: number;
  private readonly ink: Color;

  constructor(capacity: number, widthPx = 3, ink = "#ffffff", opacity = 1) {
    const g = new LineSegmentsGeometry();
    g.setPositions(new Float32Array(capacity * 6));
    g.setColors(new Float32Array(capacity * 6));
    g.instanceCount = 0;
    super(g, new LineMaterial({ linewidth: widthPx, vertexColors: true, transparent: opacity < 1, opacity }));
    this.capacity = capacity;
    this.ink = new Color(ink);
    this.frustumCulled = false;
    this.visible = false;
  }

  setSegments(segments: readonly Segment[]) {
    const n = Math.min(segments.length, this.capacity);
    const pos = (this.geometry.attributes.instanceStart as InterleavedBufferAttribute).data;
    const col = (this.geometry.attributes.instanceColorStart as InterleavedBufferAttribute).data;
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const s = segments[i];
      pos.array.set(s.from, i * 6);
      pos.array.set(s.to, i * 6 + 3);
      if (s.color) c.set(s.color);
      else c.copy(this.ink);
      col.array.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.geometry.instanceCount = n;
    // Some drivers warn about drawing zero instances.
    this.visible = n > 0;
  }

  /** Joins the points in order. The oldest are dropped when there are too many. */
  setPath(points: readonly Point3[], color?: string) {
    const from = Math.max(1, points.length - this.capacity);
    const segments: Segment[] = [];
    for (let i = from; i < points.length; i++) segments.push({ from: points[i - 1], to: points[i], color });
    this.setSegments(segments);
  }
}
