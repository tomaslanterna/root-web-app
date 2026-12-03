import { api } from "@/lib/api";

export const kycApi = {
  // El backend toma el usuario del token (Authorization); no hace falta mandarlo en el body.
  createSession: async () => {
    const { data } = await api.post("/v1/kyc/sessions");
    return data;
  },

  uploadFace: async (sessionId: string, formData: FormData) => {
    const { data } = await api.post(`/v1/kyc/sessions/${sessionId}/face`, formData);
    return data;
  },

  uploadDocument: async (sessionId: string, formData: FormData) => {
    const { data } = await api.post(`/v1/kyc/sessions/${sessionId}/document`, formData);
    return data;
  },

  submitSession: async (sessionId: string) => {
    // El backend analiza las fotos con IA en la misma request: puede pasar los 15 s por defecto.
    const { data } = await api.post(`/v1/kyc/sessions/${sessionId}/submit`, undefined, { timeout: 45000 });
    return data;
  }
};
