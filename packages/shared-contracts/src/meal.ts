import { z } from "zod";
import {
  BurdenLedgerEntrySchema,
  type BurdenLedgerEntry,
} from "@kithweal/household-covenant-schema";

export const SatisfactionRiskSchema = z.enum(["low", "medium", "high"]);
export const HouseholdFrictionSchema = z.enum(["low", "medium", "high"]);
export { BurdenLedgerEntrySchema };

export const MealHouseholdMemberSchema = z
  .object({
    memberId: z.string().min(1),
    role: z.string().min(1),
    available: z.boolean(),
    hungryNow: z.boolean(),
    canDecide: z.boolean(),
    dietaryPreferences: z.array(z.string()),
  })
  .strict();

export const MealContextSchema = z
  .object({
    familyId: z.string().min(1),
    reportedArrivalTime: z.string().optional(),
    lateByMinutes: z.number().int().nonnegative(),
    lateMembers: z.array(z.string()),
    members: z.array(MealHouseholdMemberSchema).min(1),
    pantryState: z.array(z.string()).optional(),
    dietaryConstraints: z.array(z.string()),
    scheduledDinnerTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    peacePriority: z.boolean(),
    recentMeals: z.array(z.string()),
    burdenEntries: z.array(BurdenLedgerEntrySchema),
    recentDecisionOwners: z.array(z.string()),
    frictionLevel: HouseholdFrictionSchema,
    asOf: z.iso.datetime(),
  })
  .strict();

export const MealOptionSchema = z
  .object({
    mealCode: z.string().min(1),
    mealName: z.string().min(1),
    prepMinutes: z.number().int().nonnegative(),
    prepEffort: z.number().int().min(1).max(5),
    ingredients: z.array(z.string()),
    harmonyFit: z.enum(["calming", "neutral", "friction-prone"]),
  })
  .strict();

export const MealPathSchema = z
  .object({
    mealCode: z.string(),
    mealName: z.string(),
    strategy: z.enum(["QUICK_RELIEF", "EAT_TOGETHER"]),
    prepMinutes: z.number().int().nonnegative(),
    prepEffort: z.number().int().min(1).max(5),
    arrivalAlignment: z.enum(["good", "tight", "poor"]),
    satisfactionRisk: SatisfactionRiskSchema,
    decisionOwner: z.string().nullable(),
    tradeoff: z.string(),
    effortTradeoff: z.string(),
    timingTradeoff: z.string(),
    harmonyTradeoff: z.string(),
    repeatedRecently: z.boolean(),
  })
  .strict();

export const SatisfactionRiskModelSchema = z
  .object({
    risk: SatisfactionRiskSchema,
    factors: z.array(z.string()),
  })
  .strict();

export type SatisfactionRisk = z.infer<typeof SatisfactionRiskSchema>;
export type { BurdenLedgerEntry };
export type MealContext = z.infer<typeof MealContextSchema>;
export type MealOption = z.infer<typeof MealOptionSchema>;
export type MealPath = z.infer<typeof MealPathSchema>;
export type SatisfactionRiskModel = z.infer<typeof SatisfactionRiskModelSchema>;
