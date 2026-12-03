import { App } from "@capacitor/app";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";

/**
 * Primer / segundo plano unificado. Al volver a la app llegan juntos `visibilitychange`, `focus` y, en nativo,
 * `appStateChange`: escuchar los tres por separado disparaba la misma request tres veces. Acá se juntan con un
 * debounce y solo se avisa cuando el estado cambia de verdad.
 */
export interface AppVisibilityOptions {
  /** Cuánto esperar a que se calmen los eventos antes de avisar. */
  debounceMs?: number;
}

export function isDocumentHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState !== "visible";
}

export function watchAppVisibility(
  onChange: (visible: boolean) => void,
  { debounceMs = 1000 }: AppVisibilityOptions = {},
): () => void {
  if (typeof document === "undefined") return () => undefined;
  let nativeActive = true;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nativeHandle: PluginListenerHandle | undefined;
  const isVisible = () => !isDocumentHidden() && nativeActive;
  let last = isVisible();

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (disposed) return;
      const visible = isVisible();
      if (visible === last) return;
      last = visible;
      onChange(visible);
    }, debounceMs);
  };
  const onFocus = () => {
    // `focus` solo dice "volví": en nativo puede llegar antes que appStateChange.
    nativeActive = true;
    schedule();
  };

  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("focus", onFocus);
  if (Capacitor.isNativePlatform()) {
    void App.addListener("appStateChange", ({ isActive }) => {
      nativeActive = isActive;
      schedule();
    }).then((handle) => {
      if (disposed) void handle.remove();
      else nativeHandle = handle;
    }).catch(() => undefined);
  }

  return () => {
    disposed = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", schedule);
    window.removeEventListener("focus", onFocus);
    if (nativeHandle) void nativeHandle.remove();
  };
}
