"use client";

import { Suspense } from "react";
import { useRrppReferralCapture } from "@/hooks/useRrpp";

function Capture() {
  useRrppReferralCapture();
  return null;
}

/** Guarda el `?rp=` de los links de RRPP. Lee la URL, así que va en su propio Suspense (ver el layout raíz). */
export function RrppReferralSync() {
  return (
    <Suspense fallback={null}>
      <Capture />
    </Suspense>
  );
}
