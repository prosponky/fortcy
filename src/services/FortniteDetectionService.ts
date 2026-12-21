import { invoke } from "@tauri-apps/api/core";

export type FortniteMatchState =
  | "waiting"
  | "in_match"
  | "match_ended";

export interface FortniteMatchStatus {
  matchId: string | null;
  state: FortniteMatchState;
  logFound: boolean;
  region: string | null;
  gameServerIp: string | null;
  gameServerPort: number | null;
  serverLocation: string | null;
  averageFps: number | null;
}

export interface FortniteDetectionService {
  getMatchState(): Promise<FortniteMatchStatus>;
}

export class TauriFortniteDetectionService implements FortniteDetectionService {
  getMatchState() {
    return invoke<FortniteMatchStatus>("get_match_state");
  }
}
