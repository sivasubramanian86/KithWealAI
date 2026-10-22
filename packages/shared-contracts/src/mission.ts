import type {
  Mission,
  MissionEvent,
} from "@kithweal/household-covenant-schema";

export {
  MissionEventSchema,
  MissionSchema,
  MissionStateSchema,
} from "@kithweal/household-covenant-schema";
export type {
  Mission,
  MissionEvent,
  MissionState,
} from "@kithweal/household-covenant-schema";

export interface MissionStore {
  createMission(mission: Mission): Promise<void>;
  getMission(missionId: string): Promise<Mission | null>;
  getEventByRequestId(
    missionId: string,
    requestId: string,
  ): Promise<MissionEvent | null>;
  commitTransition(
    expectedVersion: number,
    mission: Mission,
    event: MissionEvent,
  ): Promise<"committed" | "duplicate" | "version-conflict">;
}

export interface MissionQueryStore extends MissionStore {
  listActiveMissions(familyId: string): Promise<Mission[]>;
  listMissionEvents(missionId: string): Promise<MissionEvent[]>;
}
