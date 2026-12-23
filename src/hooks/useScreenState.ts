"use client";

import { useEffect, useState } from "react";
import { readScreenData, writeScreenData } from "@/lib/screenData";

/** `useState` que se acuerda si la pantalla se vuelve a armar (Next guarda 3): la pestaña interna queda donde estaba. */
export function useScreenState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => readScreenData<T>(key) ?? initial);
  useEffect(() => writeScreenData(key, value), [key, value]);
  return [value, setValue] as const;
}
