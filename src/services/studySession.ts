export type StudyMode = "new" | "mandatory" | "self";
export type SavedStudySession = {
  version: 1;
  mode: StudyMode;
  queueIds: string[];
  index: number;
  startedAt: number;
  elapsedMs: number;
  retryIds: string[];
};

function key(userId: string) { return `study-session-v1:${userId}`; }

export function saveStudySession(userId: string, value: SavedStudySession) {
  localStorage.setItem(key(userId), JSON.stringify(value));
}

export function loadStudySession(userId: string, mode: StudyMode, queueIds: string[]) {
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId)) || "null") as SavedStudySession | null;
    if (!saved || saved.version !== 1 || saved.mode !== mode) return null;
    if (saved.queueIds.join("|") !== queueIds.join("|")) return null;
    if (saved.index < 0 || saved.index > queueIds.length) return null;
    if (saved.index === queueIds.length && !saved.retryIds.length) return null;
    return saved;
  } catch { return null; }
}

export function clearStudySession(userId: string) {
  localStorage.removeItem(key(userId));
}
