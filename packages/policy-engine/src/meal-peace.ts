import {
  MealContextSchema,
  MealOptionSchema,
  MealPathSchema,
  SatisfactionRiskModelSchema,
  type BurdenLedgerEntry,
  type MealContext,
  type MealOption,
  type MealPath,
  type SatisfactionRiskModel,
} from "@kithweal/shared-contracts";

type Strategy = MealPath["strategy"];

interface RankedPath {
  path: MealPath;
  score: number;
}

export interface MealPlan {
  mode: "PEACE_FIRST" | "BALANCED";
  paths: MealPath[];
  decisionOwner: string | null;
  burdenReduction: {
    burdenType: "dinner-planning";
    relievedRole: string;
    assignedRole: string;
  } | null;
  constraints: Array<{ mealCode: string; reason: string }>;
  repeatedMealFallback: boolean;
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[_\s-]+/g, "-");
}

function burdenCounts(
  entries: BurdenLedgerEntry[],
  asOf: string,
  familyId: string,
) {
  const cutoff = new Date(asOf).getTime() - 7 * 24 * 60 * 60 * 1000;
  const counts = new Map<string, { score: number; lastAssignedAt: string }>();
  for (const entry of entries) {
    if (
      entry.familyId !== familyId ||
      new Date(`${entry.windowStart}T00:00:00.000Z`).getTime() < cutoff ||
      entry.taskTypes.some((type) => normalize(type) === "care")
    )
      continue;
    const current = counts.get(entry.memberId) ?? {
      score: 0,
      lastAssignedAt: "",
    };
    current.score += entry.assignedCount;
    if (entry.lastAssignedAt > current.lastAssignedAt) {
      current.lastAssignedAt = entry.lastAssignedAt;
    }
    counts.set(entry.memberId, current);
  }
  return counts;
}

function chooseDecisionOwner(context: MealContext) {
  const candidates = context.members.filter(
    (member) => member.available && member.canDecide,
  );
  if (!candidates.length) return { owner: null, relieved: null, score: 0 };
  const counts = burdenCounts(
    context.burdenEntries,
    context.asOf,
    context.familyId,
  );
  const repeatedOwner =
    context.recentDecisionOwners.length >= 3 &&
    context.recentDecisionOwners
      .slice(0, 3)
      .every((owner) => owner === context.recentDecisionOwners[0])
      ? context.recentDecisionOwners[0]
      : null;
  const available = candidates.filter(
    (member) => member.memberId !== repeatedOwner,
  );
  const pool = available.length ? available : candidates;
  const scores = pool
    .map((member) => counts.get(member.memberId)?.score ?? 0)
    .sort((a, b) => a - b);
  const median = scores[Math.floor(scores.length / 2)];
  const underLimit = pool.filter(
    (member) => (counts.get(member.memberId)?.score ?? 0) < 2 * median,
  );
  const eligible = underLimit.length ? underLimit : pool;
  eligible.sort((a, b) => {
    const aCount = counts.get(a.memberId) ?? { score: 0, lastAssignedAt: "" };
    const bCount = counts.get(b.memberId) ?? { score: 0, lastAssignedAt: "" };
    return (
      aCount.score - bCount.score ||
      aCount.lastAssignedAt.localeCompare(bCount.lastAssignedAt)
    );
  });
  const owner = eligible[0];
  return {
    owner,
    relieved:
      repeatedOwner && repeatedOwner !== owner.memberId
        ? (context.members.find(
            (member) => member.memberId === repeatedOwner,
          ) ?? null)
        : null,
    score: counts.get(owner.memberId)?.score ?? 0,
  };
}

function dietConflict(option: MealOption, context: MealContext): string | null {
  const ingredients = new Set(option.ingredients.map(normalize));
  const conflicts = [
    ...context.dietaryConstraints,
    ...context.members.flatMap((member) => member.dietaryPreferences),
  ].filter((constraint) => ingredients.has(normalize(constraint)));
  return conflicts.length ? [...new Set(conflicts)].join(",") : null;
}

function arrivalAlignment(minutes: number): MealPath["arrivalAlignment"] {
  if (minutes <= 5) return "good";
  if (minutes <= 15) return "tight";
  return "poor";
}

export function assessSatisfactionRisk(
  option: MealOption,
  context: MealContext,
  strategy: Strategy,
): SatisfactionRiskModel {
  const hungryCount = context.members.filter(
    (member) => member.available && member.hungryNow,
  ).length;
  const factors: string[] = [];
  if (
    context.frictionLevel === "high" &&
    (option.harmonyFit === "friction-prone" ||
      (strategy === "EAT_TOGETHER" &&
        context.lateByMinutes > 25 &&
        hungryCount > 0))
  ) {
    factors.push("HIGH_HOUSEHOLD_FRICTION");
  }
  if (
    strategy === "EAT_TOGETHER" &&
    context.lateByMinutes > 25 &&
    hungryCount > 0
  )
    factors.push("HUNGRY_MEMBERS_WAITING");
  if (option.prepEffort >= 4 && context.frictionLevel !== "low") {
    factors.push("HIGH_PREP_EFFORT_ON_TENSE_EVENING");
  }
  const risk =
    factors.includes("HIGH_HOUSEHOLD_FRICTION") || factors.length > 1
      ? "high"
      : factors.length || context.frictionLevel === "medium"
        ? "medium"
        : "low";
  return SatisfactionRiskModelSchema.parse({ risk, factors });
}

function makePath(
  option: MealOption,
  context: MealContext,
  strategy: Strategy,
  decisionOwner: string | null,
): MealPath {
  const alignmentDelta =
    strategy === "QUICK_RELIEF"
      ? Math.abs(option.prepMinutes - context.lateByMinutes)
      : Math.max(0, option.prepMinutes - context.lateByMinutes);
  const align = arrivalAlignment(alignmentDelta);
  const risk = assessSatisfactionRisk(option, context, strategy).risk;
  const hungryCount = context.members.filter(
    (member) => member.available && member.hungryNow,
  ).length;
  const effortTradeoff = `${option.prepEffort}/5 effort; about ${option.prepMinutes} minutes prep.`;
  const timingTradeoff =
    strategy === "QUICK_RELIEF"
      ? `Hungry members can eat after ${option.prepMinutes} minutes; save a portion for late arrivals.`
      : `Plan to eat together in about ${Math.max(option.prepMinutes, context.lateByMinutes)} minutes.`;
  const harmonyTradeoff =
    strategy === "QUICK_RELIEF"
      ? `Relieves ${hungryCount} hungry member${hungryCount === 1 ? "" : "s"} sooner; late arrivals may join after.`
      : "Keeps household together; hungry members wait for the late arrival.";
  return MealPathSchema.parse({
    mealCode: option.mealCode,
    mealName: option.mealName,
    strategy,
    prepMinutes: option.prepMinutes,
    prepEffort: option.prepEffort,
    arrivalAlignment: align,
    satisfactionRisk: risk,
    decisionOwner,
    effortTradeoff,
    timingTradeoff,
    harmonyTradeoff,
    tradeoff: `${effortTradeoff} ${timingTradeoff} ${harmonyTradeoff}`,
    repeatedRecently: context.recentMeals[0] === option.mealCode,
  });
}

function score(
  path: MealPath,
  context: MealContext,
  ownerBurden: number,
): number {
  const effort = path.prepMinutes + path.prepEffort * 5;
  const waitCost =
    path.strategy === "EAT_TOGETHER"
      ? context.lateByMinutes *
        context.members.filter((member) => member.hungryNow).length
      : 0;
  const riskCost = { low: 0, medium: 7, high: 18 }[path.satisfactionRisk];
  const repeatCost = path.repeatedRecently ? 40 : 0;
  const burdenCost = ownerBurden * path.prepEffort;
  const harmonyCost =
    path.harmonyTradeoff.includes("wait") && context.frictionLevel === "high"
      ? 20
      : 0;
  return (
    (context.peacePriority
      ? effort * 1.5 + waitCost * 0.5 + riskCost * 2
      : effort + waitCost + riskCost) +
    repeatCost +
    burdenCost +
    harmonyCost
  );
}

export function replanDinnerAfterDelay(
  contextInput: MealContext,
  optionsInput: MealOption[],
): MealPlan {
  const context = MealContextSchema.parse(contextInput);
  const options = optionsInput.map((option) => MealOptionSchema.parse(option));
  if (context.lateByMinutes < 1 || context.lateMembers.length === 0) {
    throw new Error("LATE_ARRIVAL_REQUIRED");
  }

  const decision = chooseDecisionOwner(context);
  const constraints: MealPlan["constraints"] = [];
  const feasible = options.filter((option) => {
    const conflict = dietConflict(option, context);
    if (conflict) {
      constraints.push({
        mealCode: option.mealCode,
        reason: `DIETARY_CONFLICT:${conflict}`,
      });
      return false;
    }
    if (
      context.pantryState &&
      option.ingredients.some(
        (ingredient) =>
          !context.pantryState?.map(normalize).includes(normalize(ingredient)),
      )
    ) {
      constraints.push({
        mealCode: option.mealCode,
        reason: "PANTRY_ITEMS_UNAVAILABLE",
      });
      return false;
    }
    return true;
  });
  const nonRepeated = feasible.filter(
    (option) => context.recentMeals[0] !== option.mealCode,
  );
  const repeatedMealFallback = feasible.length > 0 && nonRepeated.length === 0;
  const selectedOptions = nonRepeated.length ? nonRepeated : feasible;
  const strategies: Strategy[] = ["QUICK_RELIEF", "EAT_TOGETHER"];
  const ranked: RankedPath[] = selectedOptions.flatMap((option) =>
    strategies.map((strategy) => {
      const path = makePath(
        option,
        context,
        strategy,
        decision.owner?.memberId ?? null,
      );
      return { path, score: score(path, context, decision.score) };
    }),
  );
  ranked.sort(
    (a, b) =>
      a.score - b.score || a.path.mealCode.localeCompare(b.path.mealCode),
  );
  const selected = strategies
    .map((strategy) => ranked.find((entry) => entry.path.strategy === strategy))
    .filter((entry): entry is RankedPath => Boolean(entry));
  for (const entry of ranked) {
    if (selected.length === 3) break;
    if (!selected.includes(entry)) selected.push(entry);
  }
  selected.sort((a, b) => a.score - b.score);
  const burdenReduction =
    decision.relieved && decision.owner
      ? {
          burdenType: "dinner-planning" as const,
          relievedRole: decision.relieved.role,
          assignedRole: decision.owner.role,
        }
      : null;
  return {
    mode: context.peacePriority ? "PEACE_FIRST" : "BALANCED",
    paths: selected.map((entry) => entry.path),
    decisionOwner: decision.owner?.memberId ?? null,
    burdenReduction,
    constraints,
    repeatedMealFallback,
  };
}
