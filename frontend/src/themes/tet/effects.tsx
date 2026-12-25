"use client";

import { CanvasEffect } from "../shared/canvas-effect";
import { startPetals } from "./petals";

export default function TetEffects() {
  return <CanvasEffect start={startPetals} />;
}
