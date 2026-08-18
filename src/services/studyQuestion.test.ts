import { describe, expect, it } from "vitest";
import { buildStudyOptions, directionFor } from "./studyQuestion";

const words = [
  { id: "1", word: "abandon", meaning: "放弃" },
  { id: "2", word: "ability", meaning: "能力" },
  { id: "3", word: "abroad", meaning: "在国外" },
  { id: "4", word: "absence", meaning: "缺席" },
  { id: "5", word: "duplicate", meaning: "能力" },
];

describe("study questions", () => {
  it("always includes the answer and three unique distractors", () => {
    const options = buildStudyOptions(words[0], words, "en2cn", () => 0.4);
    expect(options).toHaveLength(4);
    expect(options.some(option => option.id === "1")).toBe(true);
    expect(new Set(options.map(option => option.label)).size).toBe(4);
  });

  it("switches labels for Chinese-to-English questions", () => {
    const options = buildStudyOptions(words[0], words, "cn2en", () => 0.2);
    const answer = options.find(option => option.id === "1");
    expect(answer).toEqual({ id: "1", label: "abandon", counterpart: "放弃" });
  });

  it("keeps direction stable for the same queue position", () => {
    expect(directionFor("word-1", 3)).toBe(directionFor("word-1", 3));
  });
});
