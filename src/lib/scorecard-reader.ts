import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

/**
 * Reads a photo of the paper scorecard with Claude and returns what is
 * written on it. Matching names to players and computing points happen
 * afterwards in our own code, so the model only transcribes.
 */

const side = z.object({
  player1: z.string().describe("First name as written, or empty string if blank"),
  player2: z.string().describe("Second name as written, or empty string if blank"),
  player1_sub: z.boolean().describe("Marked (SUB) or 'sub' next to the name"),
  player2_sub: z.boolean(),
});

export const cardReadoutSchema = z.object({
  date: z.string().describe("Match date as YYYY-MM-DD, or empty string if not written"),
  start_time: z.string().describe("Start time as written, e.g. 7:15, or empty string"),
  home_team: z.string().describe("Home team name as written, or empty string if blank"),
  away_team: z.string().describe("Away team name as written, or empty string if blank"),
  lines: z.array(z.object({
    line: z.number().int().describe("Line number 1-6 as printed on the card"),
    court: z.number().int().nullable().describe("Physical court number written or circled, or null"),
    home: side,
    away: side,
    set1: z.array(z.number().int()).describe("[home games, away games] for set 1, or [] if blank"),
    set2: z.array(z.number().int()).describe("[home games, away games] for set 2, or [] if blank"),
    set2_unfinished: z.boolean().describe("True if set 2 was stopped by time (score is not a finished set)"),
    tiebreak: z.array(z.number().int()).describe("[home points, away points] for the match tiebreak, or []"),
    forfeit_by: z.enum(["home", "away", "none"]).describe("Which side forfeited this line, if any"),
    written_home_points: z.number().nullable().describe("Points written for the home side, or null"),
    written_away_points: z.number().nullable().describe("Points written for the away side, or null"),
    notes: z.array(z.string()).describe("Anything a reviewer should check: crossed-out scores, unclear handwriting, handwritten notes"),
    uncertain_fields: z.array(z.string()).describe("Names of fields you are unsure about, e.g. 'home.player2', 'set2'"),
  })),
  card_notes: z.array(z.string()).describe("Notes that apply to the whole card"),
});
export type CardReadout = z.infer<typeof cardReadoutSchema>;

const SYSTEM = `You transcribe handwritten tennis league scorecards.

The card is a "Team Men's Night" score card from a tennis club. It has a home team and an away team, and six doubles lines. Each line has two home players, two away players, scores for set 1 and set 2, and sometimes a match tiebreak to 10 in place of a third set. Play is timed, so set 2 can stop before it is finished (for example 4-3). Points per line are often written in a column on the right.

Transcribe exactly what is written. Do not correct spellings or invent names. Write scores home first. If a line was forfeited, set forfeit_by and leave scores empty. Crossed-out values are not part of the result; mention them in notes. When handwriting is hard to read, give your best reading and list the field in uncertain_fields.`;

export function readerEnabled() {
  return !!process.env.ANTHROPIC_API_KEY;
}

export async function readScorecard(image: Buffer, mediaType: "image/jpeg" | "image/png" | "image/webp"): Promise<CardReadout> {
  const client = new Anthropic();
  const response = await client.messages.parse({
    model: process.env.SCORECARD_MODEL ?? "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(cardReadoutSchema) },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: image.toString("base64") } },
        { type: "text", text: "Transcribe this scorecard." },
      ],
    }],
  });
  if (response.stop_reason === "refusal") throw new Error("The photo could not be read. Enter the result by hand.");
  if (!response.parsed_output) throw new Error("The read-out came back incomplete. Try again or enter the result by hand.");
  return response.parsed_output;
}
