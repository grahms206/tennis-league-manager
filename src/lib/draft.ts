/** The editable result shown on the review screen. Shared by the photo reader, the form and the save logic. */
import { z } from "zod";

const score = z.tuple([z.number().int().min(0).max(99), z.number().int().min(0).max(99)]).nullable();

export const draftPlayerSchema = z.object({
  written: z.string(),
  playerId: z.string().uuid().nullable(),
  /** Set when the captain adds a brand-new player (e.g. a sub not yet known) */
  newName: z.string().optional(),
  isSub: z.boolean(),
  confidence: z.number().optional(),
});

export const draftLineSchema = z.object({
  lineNo: z.number().int().min(1).max(8),
  court: z.number().int().nullable(),
  home: z.array(draftPlayerSchema).length(2),
  away: z.array(draftPlayerSchema).length(2),
  set1: score,
  set2: score,
  set2Unfinished: z.boolean(),
  tiebreak: score,
  tiebreakUnfinished: z.boolean(),
  forfeitBy: z.enum(["home", "away"]).nullable(),
  writtenPoints: z.object({ home: z.number(), away: z.number() }).nullable(),
  flags: z.array(z.string()),
});

export const draftResultSchema = z.object({
  lines: z.array(draftLineSchema),
  notes: z.array(z.string()).default([]),
});

export type DraftPlayer = z.infer<typeof draftPlayerSchema>;
export type DraftLine = z.infer<typeof draftLineSchema>;
export type DraftResult = z.infer<typeof draftResultSchema>;

export function emptyDraft(lineCourts: number[]): DraftResult {
  const p = (): DraftPlayer => ({ written: "", playerId: null, isSub: false });
  return {
    notes: [],
    lines: lineCourts.map((court, i) => ({
      lineNo: i + 1, court, home: [p(), p()], away: [p(), p()],
      set1: null, set2: null, set2Unfinished: false, tiebreak: null, tiebreakUnfinished: false,
      forfeitBy: null, writtenPoints: null, flags: [],
    })),
  };
}
