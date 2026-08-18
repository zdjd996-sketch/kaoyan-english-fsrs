import { describe, expect, it } from "vitest";
import { State, type Card } from "ts-fsrs";
import { createBackupV2, parseImportJson } from "./backupCodec";

const card = {
  state: State.Review,
  stability: 8,
  difficulty: 4.5,
  due: new Date("2026-08-20T00:00:00.000Z"),
  last_review: new Date("2026-08-18T00:00:00.000Z"),
  reps: 3,
  lapses: 1,
  learning_steps: 0,
} as Card;

describe("backup codec", () => {
  it("round-trips the canonical V2 backup", () => {
    const backup = createBackupV2({
      words: [{ id: "w1", word: "abandon", meaning: "放弃" }],
      cards: [{ wordId: "w1", card }],
      reviews: [{ id: "r1", wordId: "w1", reviewedAt: Date.parse("2026-08-18T00:00:00.000Z"), rating: 3, log: {} as never, card }],
      settings: { dailyNewQuota: 100 },
    });
    const parsed = parseImportJson(backup);
    expect(parsed.kind).toBe("backup-v2");
    expect(parsed.words).toHaveLength(1);
    expect(parsed.cards[0].card.stability).toBe(8);
    expect(parsed.reviews[0].sourceId).toBe("r1");
  });

  it("normalizes legacy V3 progress and reports ignored words", () => {
    const parsed = parseImportJson({
      words: {
        abandon: { status: "review", fsrs: { state: 2, stability: 5, difficulty: 5, due: "2026-08-20T00:00:00Z", reps: 2, lapses: 0 } },
        easy: { status: "ignored" },
      },
      stats: { totalLearned: 1 },
      studyGoal: 80,
      _customVocab: [{ word: "abandon", meaning: "放弃" }],
    });
    expect(parsed.kind).toBe("legacy-progress");
    expect(parsed.settings?.dailyNewQuota).toBe(100);
    expect(parsed.cards).toHaveLength(1);
    expect(parsed.ignored).toBe(1);
  });

  it("recognizes exported and legacy review logs before schema dispatch", () => {
    const parsed = parseImportJson({ schemaVersion: 2, type: "review-log", logs: [{ id: "old", word: "abandon", reviewedAt: "2026-08-18T00:00:00Z", rating: 3 }] });
    expect(parsed.kind).toBe("legacy-reviews");
    expect(parsed.reviews).toHaveLength(1);
    expect(parsed.words[0].word).toBe("abandon");
  });

  it("deduplicates vocabulary rows without deleting useful meaning", () => {
    const parsed = parseImportJson([{ word: " Abandon ", meaning: "" }, { word: "abandon", meaning: "放弃" }]);
    expect(parsed.words).toEqual([expect.objectContaining({ word: "abandon", meaning: "放弃" })]);
    expect(parsed.duplicateWords).toBe(1);
  });
});
