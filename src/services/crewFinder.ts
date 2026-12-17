import { api } from "@/lib/api";
import type { CrewFinderAutoShareInput, CrewFinderShareInput, CrewFinderState } from "@/types/crewFinder";

/** "Buscar a la crew" en la fiesta. Ver `src/lib/crewFinder.ts` y `CREW_FINDER.md` del backend. */
export const crewFinderApi = {
  /** Estado sin compartir (las ubicaciones vienen vacías hasta que compartas la tuya). */
  getState: async (crewId: string): Promise<CrewFinderState> => {
    const { data } = await api.get<CrewFinderState>(`/v1/crews/${encodeURIComponent(crewId)}/finder`);
    return data;
  },

  /** Comparte (o renueva) tu ubicación y tus tokens UWB, y devuelve el estado. La pantalla lo llama cada ~4 s. */
  share: async (crewId: string, input: CrewFinderShareInput): Promise<CrewFinderState> => {
    const { data } = await api.put<CrewFinderState>(`/v1/crews/${encodeURIComponent(crewId)}/finder`, input, { timeout: 10_000 });
    return data;
  },

  /** Deja de compartir: tu crew deja de ver tu ubicación en el acto. */
  stop: async (crewId: string): Promise<void> => {
    await api.delete(`/v1/crews/${encodeURIComponent(crewId)}/finder`);
  },

  /** Push "te está buscando" a un amigo (como mucho uno cada 3 min). */
  ping: async (crewId: string, userId: string): Promise<void> => {
    await api.post(`/v1/crews/${encodeURIComponent(crewId)}/finder/ping`, { userId });
  },

  /** Activa o apaga "compartir en las fiestas" en la crew. Apagarlo oculta tu ubicación en el acto. */
  setAutoShare: async (crewId: string, enabled: boolean): Promise<CrewFinderState> => {
    const { data } = await api.put<CrewFinderState>(`/v1/crews/${encodeURIComponent(crewId)}/finder/auto`, { enabled });
    return data;
  },

  /**
   * Un solo sí: "compartir en las fiestas" en todas tus crews, también las nuevas (una crew apagada a mano queda
   * afuera). Apagarlo deja de compartir en todas en el acto.
   */
  setGlobalAutoShare: async (enabled: boolean): Promise<boolean> => {
    const { data } = await api.put<{ enabled: boolean }>(`/v1/finder/auto-share`, { enabled });
    return !!data?.enabled;
  },

  /**
   * Manda tu ubicación a las crews donde activaste "compartir en las fiestas". El backend la guarda solo si tenés una
   * fiesta con "voy" entre 2 h antes del inicio y 1 h después del fin; devuelve en cuántas crews la guardó.
   */
  autoShare: async (input: CrewFinderAutoShareInput): Promise<number> => {
    const { data } = await api.post<{ crews: number }>(`/v1/finder/auto-share`, input, { timeout: 10_000 });
    return data?.crews ?? 0;
  },
};
