import { describe, expect, it } from "vitest";
import type {
  BurdenLedgerEntry,
  MealContext,
  MealOption,
} from "@kithweal/shared-contracts";
import {
  assessSatisfactionRisk,
  replanDinnerAfterDelay,
} from "./meal-peace.js";

const asOf = "2026-10-22T17:00:00.000Z";

function entry(
  memberId: string,
  assignedCount: number,
  taskTypes = ["dinner-planning"],
): BurdenLedgerEntry {
  return {
    familyId: "family-1",
    memberId,
    windowStart: "2026-10-20",
    assignedCount,
    taskTypes,
    lastAssignedAt: "2026-10-21T18:00:00.000Z",
    ttl: 1_800_000_000,
  };
}

function context(overrides: Partial<MealContext> = {}): MealContext {
  return {
    familyId: "family-1",
    lateByMinutes: 40,
    lateMembers: ["jordan"],
    members: [
      {
        memberId: "alex",
        role: "primary-carer",
        available: true,
        hungryNow: true,
        canDecide: true,
        dietaryPreferences: [],
      },
      {
        memberId: "jordan",
        role: "co-resident",
        available: false,
        hungryNow: true,
        canDecide: false,
        dietaryPreferences: [],
      },
      {
        memberId: "sam",
        role: "co-resident",
        available: true,
        hungryNow: true,
        canDecide: true,
        dietaryPreferences: [],
      },
    ],
    dietaryConstraints: [],
    peacePriority: true,
    recentMeals: [],
    burdenEntries: [],
    recentDecisionOwners: [],
    frictionLevel: "medium",
    asOf,
    ...overrides,
  };
}

const options: MealOption[] = [
  {
    mealCode: "tomato-pasta",
    mealName: "Tomato pasta",
    prepMinutes: 15,
    prepEffort: 2,
    ingredients: ["tomato", "pasta"],
    harmonyFit: "calming",
  },
  {
    mealCode: "peanut-stir-fry",
    mealName: "Peanut stir-fry",
    prepMinutes: 20,
    prepEffort: 3,
    ingredients: ["peanut", "vegetables"],
    harmonyFit: "neutral",
  },
  {
    mealCode: "slow-curry",
    mealName: "Slow curry",
    prepMinutes: 55,
    prepEffort: 5,
    ingredients: ["lentils", "rice"],
    harmonyFit: "friction-prone",
  },
];

describe("Meal Peace dinner re-planning", () => {
  it("moves decision ownership when one person repeatedly carries dinner planning", () => {
    const plan = replanDinnerAfterDelay(
      context({
        recentDecisionOwners: ["alex", "alex", "alex"],
        burdenEntries: [entry("alex", 6), entry("sam", 1)],
      }),
      options,
    );
    expect(plan.decisionOwner).toBe("sam");
    expect(plan.burdenReduction).toEqual({
      burdenType: "dinner-planning",
      relievedRole: "primary-carer",
      assignedRole: "co-resident",
    });
    expect(plan.paths.every((path) => path.decisionOwner === "sam")).toBe(true);
  });

  it("re-plans around the late arrival and returns both quick relief and together paths", () => {
    const plan = replanDinnerAfterDelay(context(), options);
    expect(plan.paths.length).toBeLessThanOrEqual(3);
    expect(plan.paths.map((path) => path.strategy)).toEqual(
      expect.arrayContaining(["QUICK_RELIEF", "EAT_TOGETHER"]),
    );
    expect(
      plan.paths.every(
        (path) =>
          path.tradeoff &&
          path.effortTradeoff &&
          path.timingTradeoff &&
          path.harmonyTradeoff,
      ),
    ).toBe(true);
    expect(
      plan.paths.find((path) => path.strategy === "QUICK_RELIEF")
        ?.timingTradeoff,
    ).toContain("save a portion");
  });

  it("excludes meals that conflict with any household dietary need", () => {
    const plan = replanDinnerAfterDelay(
      context({
        members: context().members.map((member) =>
          member.memberId === "jordan"
            ? { ...member, dietaryPreferences: ["peanut"] }
            : member,
        ),
      }),
      options,
    );
    expect(
      plan.paths.every((path) => path.mealCode !== "peanut-stir-fry"),
    ).toBe(true);
    expect(plan.constraints).toContainEqual({
      mealCode: "peanut-stir-fry",
      reason: "DIETARY_CONFLICT:peanut",
    });
  });

  it("shows quick relief versus waiting together on a hungry, tense evening", () => {
    const tense = context({ frictionLevel: "high" });
    const quick = options[0];
    const quickRisk = assessSatisfactionRisk(quick, tense, "QUICK_RELIEF");
    const togetherRisk = assessSatisfactionRisk(quick, tense, "EAT_TOGETHER");
    expect(quickRisk.risk).toBe("low");
    expect(togetherRisk.risk).toBe("high");
    const plan = replanDinnerAfterDelay(tense, [quick]);
    expect(
      plan.paths.find((path) => path.strategy === "QUICK_RELIEF")
        ?.satisfactionRisk,
    ).toBe("low");
    expect(
      plan.paths.find((path) => path.strategy === "EAT_TOGETHER")
        ?.harmonyTradeoff,
    ).toContain("wait");
    expect(plan.mode).toBe("PEACE_FIRST");
  });

  it("lets peace-first ranking trade extra prep for a calmer option", () => {
    const choices: MealOption[] = [
      {
        mealCode: "fast-but-tense",
        mealName: "Fast spicy meal",
        prepMinutes: 10,
        prepEffort: 1,
        ingredients: ["rice"],
        harmonyFit: "friction-prone",
      },
      {
        mealCode: "calm-and-slower",
        mealName: "Calm baked meal",
        prepMinutes: 20,
        prepEffort: 3,
        ingredients: ["potato"],
        harmonyFit: "calming",
      },
    ];
    const peaceFirst = replanDinnerAfterDelay(
      context({ frictionLevel: "high", peacePriority: true }),
      choices,
    );
    const balanced = replanDinnerAfterDelay(
      context({ frictionLevel: "high", peacePriority: false }),
      choices,
    );
    expect(peaceFirst.paths[0].mealCode).toBe("calm-and-slower");
    expect(balanced.paths[0].mealCode).toBe("fast-but-tense");
  });

  it("does not count care burden or another family's history", () => {
    const plan = replanDinnerAfterDelay(
      context({
        burdenEntries: [
          entry("sam", 10, ["care"]),
          { ...entry("alex", 9), familyId: "other-family" },
        ],
      }),
      [options[0]],
    );
    expect(plan.decisionOwner).toBe("alex");
  });

  it("handles validation errors, pantry constraints, repeated meal fallback, single hungry member, and burden tie-breakers", () => {
    expect(() =>
      replanDinnerAfterDelay(context({ lateByMinutes: 0 }), options),
    ).toThrow("LATE_ARRIVAL_REQUIRED");

    const pantryPlan = replanDinnerAfterDelay(
      context({
        pantryState: ["tomato", "pasta"],
        recentMeals: ["tomato-pasta"],
        members: [
          {
            memberId: "alex",
            role: "primary-carer",
            available: true,
            hungryNow: true,
            canDecide: true,
            dietaryPreferences: [],
          },
          {
            memberId: "jordan",
            role: "co-resident",
            available: false,
            hungryNow: false,
            canDecide: false,
            dietaryPreferences: [],
          },
        ],
        recentDecisionOwners: ["alex", "alex", "alex"],
        burdenEntries: [
          {
            ...entry("alex", 1),
            windowStart: "2026-10-01",
          },
          entry("alex", 2),
          {
            ...entry("alex", 1),
            lastAssignedAt: "2026-10-22T00:00:00.000Z",
          },
        ],
        frictionLevel: "low",
      }),
      options,
    );
    expect(pantryPlan.repeatedMealFallback).toBe(true);
    expect(pantryPlan.constraints).toEqual(
      expect.arrayContaining([
        { mealCode: "peanut-stir-fry", reason: "PANTRY_ITEMS_UNAVAILABLE" },
      ]),
    );
    expect(
      pantryPlan.paths.find((p) => p.strategy === "QUICK_RELIEF")
        ?.harmonyTradeoff,
    ).toContain("1 hungry member ");

    const noDeciderPlan = replanDinnerAfterDelay(
      context({
        lateByMinutes: 10,
        frictionLevel: "medium",
        members: [
          {
            memberId: "alex",
            role: "parent",
            available: false,
            hungryNow: false,
            canDecide: false,
            dietaryPreferences: [],
          },
        ],
        recentDecisionOwners: ["ghost", "ghost", "ghost"],
      }),
      [
        {
          mealCode: "high-effort",
          mealName: "High effort",
          prepMinutes: 20,
          prepEffort: 4,
          ingredients: ["rice"],
          harmonyFit: "neutral",
        },
        {
          mealCode: "quick-bite",
          mealName: "Quick bite",
          prepMinutes: 10,
          prepEffort: 1,
          ingredients: ["bread"],
          harmonyFit: "calming",
        },
      ],
    );
    expect(noDeciderPlan.decisionOwner).toBeNull();
    expect(noDeciderPlan.paths).toHaveLength(3);
    expect(noDeciderPlan.paths[0]?.arrivalAlignment).toBe("good");

    const ghostRelieved = replanDinnerAfterDelay(
      context({
        recentDecisionOwners: ["ghost", "ghost", "ghost"],
        burdenEntries: [entry("alex", 4), entry("sam", 4)],
      }),
      [options[0]],
    );
    expect(ghostRelieved.burdenReduction).toBeNull();

    const zeroMedianPool = replanDinnerAfterDelay(
      context({
        burdenEntries: [],
        members: context().members.map((m) =>
          m.memberId === "sam" ? { ...m, available: true, canDecide: true } : m,
        ),
      }),
      [options[0]],
    );
    expect(zeroMedianPool.decisionOwner).toBe("alex");

    expect(
      assessSatisfactionRisk(
        { ...options[2], harmonyFit: "friction-prone", prepEffort: 2 },
        context({ frictionLevel: "high", lateByMinutes: 5 }),
        "QUICK_RELIEF",
      ),
    ).toMatchObject({ risk: "high", factors: ["HIGH_HOUSEHOLD_FRICTION"] });

    expect(
      assessSatisfactionRisk(
        options[0],
        context({ frictionLevel: "medium", lateByMinutes: 5 }),
        "QUICK_RELIEF",
      ),
    ).toMatchObject({ risk: "medium", factors: [] });
  });
});
