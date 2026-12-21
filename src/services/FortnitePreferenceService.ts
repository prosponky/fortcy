import { invoke } from "@tauri-apps/api/core";
export interface LocalFortnitePreference { regionCode: string; subregionCode: string; profilePath: string }
export interface FortnitePreferenceService {
  getLocalPreference(): Promise<LocalFortnitePreference>;
  setLocalPreference(subregionId: string): Promise<LocalFortnitePreference>;
}
export class TauriFortnitePreferenceService implements FortnitePreferenceService {
  getLocalPreference(): Promise<LocalFortnitePreference> { return invoke("get_local_fortnite_preference"); }
  setLocalPreference(subregionId: string): Promise<LocalFortnitePreference> {
    return invoke("set_local_fortnite_preference", { subregionId });
  }
}
