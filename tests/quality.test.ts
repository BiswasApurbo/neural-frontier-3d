import { describe, expect, it } from "vitest";
import { initialQuality, sampleQuality } from "@/lib/engine/quality";

const feed = (fps: number[], start = initialQuality()) => fps.reduce(sampleQuality, start);

describe("adaptive quality", () => {
  it("ignores a single slow second", () => expect(feed([20, 60, 20, 60]).tier).toBe(0));
  it("drops one level after two slow seconds in a row", () => expect(feed([30, 30]).tier).toBe(1));
  it("climbs back after a steady fast spell, but only twice", () => {
    const fast = Array<number>(8).fill(60);
    let q = feed([20, 20]);
    for (let i = 0; i < 5; i++) q = feed([...fast, 20, 20], q);
    expect(q.upgrades).toBe(0);
    expect(feed(Array<number>(50).fill(60), q).tier).toBe(q.tier);
  });
  it("suggests the flat view only when the lowest level still crawls", () => {
    const low = initialQuality(3);
    expect(feed([10, 10, 10], low).struggling).toBe(false);
    expect(feed([10, 10, 10, 10], low).struggling).toBe(true);
    expect(feed([30, 30, 30, 30], low).struggling).toBe(false);
  });
});
