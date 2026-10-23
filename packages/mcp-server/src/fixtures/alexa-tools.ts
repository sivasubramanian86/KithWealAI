import type {
  CovenantCompilationStore,
  CovenantContract,
  CovenantDraft,
  Mission,
  MissionEvent,
  MissionQueryStore,
} from "@kithweal/shared-contracts";
import type { AlexaToolDependencies } from "../tool-handlers.js";

export const validCovenantProposal = {
  type: "meal",
  boundRoles: ["parent"],
  trigger: { code: "late_arrival", params: { minutes: 30 } },
  boundary: {
    autonomousActions: ["show_checklist"],
    confirmationRequiredActions: ["notify_role"],
  },
  sensitivity: "low",
  quietHours: {
    startHH: 22,
    startMM: 0,
    endHH: 7,
    endMM: 0,
    timezone: "America/Los_Angeles",
  },
  escalationPath: [
    {
      stepIndex: 1,
      action: "notify_role",
      targetRole: "parent",
      windowMinutes: 15,
      severity: "normal",
    },
  ],
  completionSemantics: "explicit-confirmation-required",
  ambiguityPolicy: "hold-and-retry",
  exceptions: [],
  rules: [
    {
      ruleId: "late-arrival",
      description: "Re-plan dinner after a delay",
      condition: { code: "late_arrival", params: { minutes: 30 } },
    },
  ],
  confidence: 0.99,
  ambiguities: [],
};

export class FixtureCovenantStore implements CovenantCompilationStore {
  draft: CovenantDraft | null = null;
  contract: CovenantContract | null = null;
  saveCount = 0;

  async getActiveCovenant() {
    return null;
  }

  async getCompilation(familyId: string, draftId: string) {
    if (this.draft?.familyId !== familyId || this.draft.draftId !== draftId) {
      return null;
    }
    return { draft: this.draft, contract: this.contract };
  }

  async saveCompilation(
    draft: CovenantDraft,
    contract: CovenantContract | null,
  ) {
    this.saveCount += 1;
    this.draft = draft;
    this.contract = contract;
  }
}

export class FixtureMissionStore implements MissionQueryStore {
  missions = new Map<string, Mission>();
  events = new Map<string, MissionEvent>();

  async createMission(mission: Mission) {
    if (this.missions.has(mission.missionId)) throw new Error("MISSION_EXISTS");
    this.missions.set(mission.missionId, structuredClone(mission));
  }

  async getMission(missionId: string) {
    return structuredClone(this.missions.get(missionId) ?? null);
  }

  async getEventByRequestId(missionId: string, requestId: string) {
    return this.events.get(`${missionId}:${requestId}`) ?? null;
  }

  async listActiveMissions(familyId: string) {
    return [...this.missions.values()].filter(
      (mission) =>
        mission.familyId === familyId &&
        !["DRAFT", "COMPLETED", "CANCELLED"].includes(mission.state),
    );
  }

  async listMissionEvents(missionId: string) {
    return [...this.events.values()].filter(
      (event) => event.missionId === missionId,
    );
  }

  async commitTransition(
    expectedVersion: number,
    mission: Mission,
    event: MissionEvent,
  ) {
    const key = `${mission.missionId}:${event.requestId}`;
    if (this.events.has(key)) return "duplicate" as const;
    const current = this.missions.get(mission.missionId);
    if (!current || current.version !== expectedVersion)
      return "version-conflict" as const;
    this.missions.set(mission.missionId, structuredClone(mission));
    this.events.set(key, structuredClone(event));
    return "committed" as const;
  }
}

export const missionFixture: Mission = {
  missionId: "med-mission-1",
  familyId: "family-1",
  missionType: "medication",
  state: "ACTIVE",
  version: 1,
  updatedAt: "2026-10-22T17:00:00.000Z",
};

export const toolInputFixtures = {
  create_covenant: {
    familyId: "family-1",
    utterance: "When dinner is delayed, re-plan calmly.",
    requestId: "covenant-request-1",
  },
  get_active_missions: { familyId: "family-1" },
  triage_kitchen_leak: {
    familyId: "family-1",
    missionId: "leak-mission-1",
    requestId: "leak-request-1",
    actor: "adult-1",
    leakLocation: "under the sink",
    severity: "medium",
    reportedAt: "2026-10-22T17:00:00.000Z",
  },
  confirm_medication_taken: {
    missionId: "med-mission-1",
    expectedVersion: 1,
    requestId: "dose-request-1",
    actor: "adult-1",
    medicationLabel: "evening dose",
    confirmed: true,
    confirmedAt: "2026-10-22T17:10:00.000Z",
  },
  evaluate_escalation: {
    missedCount: 2,
    threshold: 2,
    targetCandidates: ["adult-1", "adult-2"],
    burdenScores: [
      {
        memberId: "adult-1",
        score: 4,
        lastAssignedAt: "2026-10-21T17:00:00.000Z",
      },
      {
        memberId: "adult-2",
        score: 1,
        lastAssignedAt: "2026-10-20T17:00:00.000Z",
      },
    ],
  },
  replan_family_meal: {
    context: {
      familyId: "family-1",
      lateByMinutes: 40,
      lateMembers: ["adult-2"],
      members: [
        {
          memberId: "adult-1",
          role: "parent",
          available: true,
          hungryNow: true,
          canDecide: true,
          dietaryPreferences: [],
        },
        {
          memberId: "adult-2",
          role: "co-resident",
          available: false,
          hungryNow: true,
          canDecide: false,
          dietaryPreferences: [],
        },
      ],
      dietaryConstraints: [],
      peacePriority: true,
      recentMeals: [],
      burdenEntries: [],
      recentDecisionOwners: [],
      frictionLevel: "medium",
      asOf: "2026-10-22T17:00:00.000Z",
    },
    mealOptions: [
      {
        mealCode: "pasta",
        mealName: "Tomato pasta",
        prepMinutes: 15,
        prepEffort: 2,
        ingredients: ["tomato"],
        harmonyFit: "calming",
      },
    ],
  },
  replay_covenant_scenario: {
    familyId: "family-1",
    missionId: "med-mission-1",
    alternatePath: {},
  },
  audit_household_burden: {
    familyId: "family-1",
    lookbackDays: 7,
  },
  generate_caregiver_handover: {
    familyId: "family-1",
    careRecipientId: "recipient-1",
    lookbackHours: 12,
  },
} as const;

export function createFixtureDependencies(): AlexaToolDependencies {
  const covenantStore = new FixtureCovenantStore();
  const missionStore = new FixtureMissionStore();
  missionStore.missions.set(
    missionFixture.missionId,
    structuredClone(missionFixture),
  );
  return {
    covenantStore,
    proposer: { propose: async () => structuredClone(validCovenantProposal) },
    missionStore,
    now: () => new Date("2026-10-22T17:30:00.000Z"),
    createId: () => "event-fixture-1",
  };
}
