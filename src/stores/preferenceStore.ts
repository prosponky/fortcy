import { create } from "zustand";
import { services } from "../services";
import type { LocalFortnitePreference } from "../services/FortnitePreferenceService";
import { fortniteSubregions } from "../services/PingService";
interface PreferenceStore {
  preference: LocalFortnitePreference | null; isSaving: boolean; savedLocally: boolean; error: string | null;
  loadPreference(): Promise<void>; savePreference(subregionId: string): Promise<void>;
}
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const usePreferenceStore = create<PreferenceStore>((set, get) => {
  let revision = 0;
  return {
    preference: null, isSaving: false, savedLocally: false, error: null,
    loadPreference: async () => {
      if (get().isSaving) return;
      const current = ++revision;
      try { const preference = await services.fortnitePreference.getLocalPreference();
        if (revision === current) set({ preference, savedLocally: false, error: null });
      } catch (error) { if (revision === current) set({ preference: null, error: message(error) }); }
    },
    savePreference: async subregionId => {
      if (get().isSaving) return;
      if (!fortniteSubregions.some(s => s.id === subregionId)) { set({ savedLocally: false, error: "Unknown Fortnite subregion." }); return; }
      ++revision; set({ isSaving: true, savedLocally: false, error: null });
      try { const preference = await services.fortnitePreference.setLocalPreference(subregionId);
        set({ preference, savedLocally: true });
      } catch (error) { set({ error: message(error), savedLocally: false }); }
      finally { set({ isSaving: false }); }
    },
  };
});
