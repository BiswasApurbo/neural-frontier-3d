"use client";

import { useEffect } from "react";
import { useAppState } from "@/lib/state/store";

/** Mirrors the movement setting onto <html>, where the stylesheet reads it. */
export function MotionAttribute() {
  const motion = useAppState((s) => s.settings.motion);
  useEffect(() => {
    if (motion === "system") delete document.documentElement.dataset.motion;
    else document.documentElement.dataset.motion = motion;
  }, [motion]);
  return null;
}
