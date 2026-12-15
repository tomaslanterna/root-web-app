import { api } from "@/lib/api";
import type { CrewFinderShareInput, CrewFinderState } from "@/types/crewFinder";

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
};
