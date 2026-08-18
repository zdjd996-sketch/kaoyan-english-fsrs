import { describe, expect, it } from "vitest";
import { clearStudySession, loadStudySession, saveStudySession } from "./studySession";

describe("study session persistence", () => {
  it("restores only when user, mode, and queue identity match", () => {
    saveStudySession("u1", { version: 1, mode: "new", queueIds: ["a", "b"], index: 1, startedAt: 10, elapsedMs: 2000, retryIds: ["a"] });
    expect(loadStudySession("u1", "new", ["a", "b"])?.index).toBe(1);
    expect(loadStudySession("u1", "self", ["a", "b"])).toBeNull();
    expect(loadStudySession("u1", "new", ["b", "a"])).toBeNull();
    expect(loadStudySession("u2", "new", ["a", "b"])).toBeNull();
  });

  it("keeps end-of-queue retry state and can be cleared", () => {
    saveStudySession("u1", { version: 1, mode: "mandatory", queueIds: ["a"], index: 1, startedAt: 10, elapsedMs: 2000, retryIds: ["a"] });
    expect(loadStudySession("u1", "mandatory", ["a"])?.retryIds).toEqual(["a"]);
    clearStudySession("u1");
    expect(loadStudySession("u1", "mandatory", ["a"])).toBeNull();
  });
});
