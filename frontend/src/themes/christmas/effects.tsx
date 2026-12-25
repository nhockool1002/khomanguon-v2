"use client";

import { CanvasEffect } from "../shared/canvas-effect";
import { startSnow } from "./snow";

export default function ChristmasEffects() {
  return <CanvasEffect start={startSnow} />;
}
