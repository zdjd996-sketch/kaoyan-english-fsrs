import type { Card, Rating } from "ts-fsrs";
import type { StoredCard, StoredReview, Word } from "../types";

export type CardSnapshot = {
  state: string | number;
  stability: number;
  difficulty: number;
  dueAt: string;
  lastReviewAt?: string;
  reviewCount: number;
  wrongCount: number;
  correctCount: number;
};

export type ImportReview = {
  sourceId?: string;
  sourceWordId?: string;
  word?: string;
  reviewedAt: string;
  rating: number;
  card?: CardSnapshot;
};

export type ParsedImport = {
  kind: "backup-v2" | "backup-v1" | "legacy-progress" | "legacy-reviews" | "vocabulary";
  words: Word[];
  cards: Array<{ sourceWordId?: string; word?: string; card: CardSnapshot }>;
  reviews: ImportReview[];
  settings?: { dailyNewQuota?: number; dailyReviewQuota?: number; timezone?: string; soundEnabled?: boolean; autoPlayExample?: boolean };
  ignored: number;
  sourceRows: number;
  duplicateWords: number;
};

export type BackupV2 = {
  schemaVersion: 2;
  exportedAt: string;
  account?: { id?: string; email?: string; nickname?: string };
  settings?: ParsedImport["settings"];
  words: Word[];
  cards: Array<{ wordId: string; card: CardSnapshot }>;
  reviews: Array<ImportReview & { sourceId: string; sourceWordId: string }>;
};

export function normalizeWordKey(value: unknown) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function pick(row: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  return "";
}

export function normalizeVocabularyRow(row: Record<string, unknown>): Word | null {
  const word = pick(row, "word", "Word", "单词", "词汇", "英文", "English", "term");
  if (!word) return null;
  const tags = pick(row, "tags", "Tags", "标签");
  const years = pick(row, "examYears", "ExamYears", "年份", "真题年份");
  return {
    id: pick(row, "id", "ID", "编号") || undefined,
    word,
    meaning: pick(row, "meaning", "Meaning", "释义", "中文", "中文释义", "词义", "translation", "翻译"),
    type: pick(row, "type", "Type", "词性", "词性/短语", "part of speech", "POS") || undefined,
    category: pick(row, "category", "Category", "分类", "类别") || undefined,
    example: pick(row, "example", "Example", "例句", "真题例句", "sentence", "Sentence", "语境") || undefined,
    tags: tags ? tags.split(/[,，、;；|]/).map(value => value.trim()).filter(Boolean) : undefined,
    examYears: years ? years.split(/[,，、;；|]/).map(Number).filter(Number.isFinite) : undefined,
  };
}

function validDate(value: unknown, fallback = new Date(0).toISOString()) {
  const date = value instanceof Date ? value : new Date(typeof value === "number" ? value : String(value ?? ""));
  return Number.isFinite(date.getTime()) ? date.toISOString() : fallback;
}

function cardSnapshot(value: unknown): CardSnapshot | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  const due = row.dueAt ?? row.due ?? row.nextReview;
  if (!due) return undefined;
  const reps = Number(row.reviewCount ?? row.reps ?? 0);
  const lapses = Number(row.wrongCount ?? row.lapses ?? 0);
  return {
    state: (row.state ?? row.fsrsState ?? "new") as string | number,
    stability: Number(row.stability ?? 0) || 0,
    difficulty: Number(row.difficulty ?? 5) || 5,
    dueAt: validDate(due),
    lastReviewAt: row.lastReviewAt || row.last_review || row.lastReview ? validDate(row.lastReviewAt ?? row.last_review ?? row.lastReview) : undefined,
    reviewCount: reps,
    wrongCount: lapses,
    correctCount: Number(row.correctCount ?? row.correct ?? Math.max(0, reps - lapses)) || 0,
  };
}

function dedupeWords(rows: Word[]) {
  const unique = new Map<string, Word>();
  for (const row of rows) {
    const key = normalizeWordKey(row.word);
    if (!key) continue;
    const previous = unique.get(key);
    unique.set(key, previous ? { ...previous, ...row, id: previous.id || row.id, meaning: row.meaning || previous.meaning } : row);
  }
  return { words: [...unique.values()], duplicates: Math.max(0, rows.length - unique.size) };
}

function parseRows(rows: Record<string, unknown>[]): ParsedImport {
  const normalized = rows.map(normalizeVocabularyRow).filter((row): row is Word => Boolean(row));
  const result = dedupeWords(normalized);
  if (!result.words.length) throw new Error("没有识别到词汇，请确认文件中存在“单词/word”列。");
  return { kind: "vocabulary", words: result.words, cards: [], reviews: [], ignored: 0, sourceRows: rows.length, duplicateWords: result.duplicates };
}

function parseLegacyProgress(data: Record<string, unknown>): ParsedImport {
  const states = data.words as Record<string, Record<string, unknown>>;
  const custom = Array.isArray(data._customVocab) ? data._customVocab as Record<string, unknown>[] : [];
  const customByWord = new Map(custom.map(row => [normalizeWordKey(row.word), row]));
  const words: Word[] = [];
  const cards: ParsedImport["cards"] = [];
  let ignored = 0;
  for (const [word, state] of Object.entries(states)) {
    const customWord = normalizeVocabularyRow(customByWord.get(normalizeWordKey(word)) || { word });
    if (customWord) words.push(customWord);
    if (state.status === "ignored") { ignored++; continue; }
    const snapshot = cardSnapshot(state.fsrs || state);
    if (snapshot) cards.push({ word, card: snapshot });
  }
  const result = dedupeWords(words);
  const quota = Number(data.studyGoal);
  return { kind: "legacy-progress", words: result.words, cards, reviews: [], settings: Number.isFinite(quota) ? { dailyNewQuota: quota === 80 ? 100 : quota } : undefined, ignored, sourceRows: words.length, duplicateWords: result.duplicates };
}

function parseReviewLogs(data: Record<string, unknown>): ParsedImport {
  const logs = data.logs as Record<string, unknown>[];
  const reviews = logs.map(row => ({
    sourceId: pick(row, "id", "reviewId") || undefined,
    word: pick(row, "w", "word"),
    reviewedAt: validDate(row.t ?? row.reviewedAt, new Date().toISOString()),
    rating: Number(row.r ?? row.rating ?? (row.c ? 3 : 1)),
    card: cardSnapshot(row.after ?? row.card),
  })).filter(row => row.word && row.rating >= 1 && row.rating <= 4);
  const result = dedupeWords(reviews.map(row => ({ word: row.word!, meaning: "" })));
  return { kind: "legacy-reviews", words: result.words, cards: [], reviews, ignored: 0, sourceRows: logs.length, duplicateWords: result.duplicates };
}

function parseBackup(data: Record<string, unknown>, version: 1 | 2): ParsedImport {
  const rawWords = Array.isArray(data.words) ? data.words as Record<string, unknown>[] : [];
  const normalized = rawWords.map(normalizeVocabularyRow).filter((row): row is Word => Boolean(row));
  const result = dedupeWords(normalized);
  const cards = (Array.isArray(data.cards) ? data.cards : []).map(value => {
    const row = value as Record<string, unknown>;
    const snapshot = cardSnapshot(row.card ?? row);
    return snapshot ? { sourceWordId: String(row.wordId ?? "") || undefined, word: pick(row, "word"), card: snapshot } : null;
  }).filter((row): row is NonNullable<typeof row> => Boolean(row));
  const reviews = (Array.isArray(data.reviews) ? data.reviews : []).map(value => {
    const row = value as Record<string, unknown>;
    const snapshot = cardSnapshot(row.card);
    return {
      sourceId: String(row.sourceId ?? row.id ?? "") || undefined,
      sourceWordId: String(row.sourceWordId ?? row.wordId ?? "") || undefined,
      word: pick(row, "word") || undefined,
      reviewedAt: validDate(row.reviewedAt, new Date().toISOString()),
      rating: Number(row.rating),
      card: snapshot,
    };
  }).filter(row => row.rating >= 1 && row.rating <= 4);
  return { kind: version === 2 ? "backup-v2" : "backup-v1", words: result.words, cards, reviews, settings: data.settings as ParsedImport["settings"], ignored: 0, sourceRows: rawWords.length, duplicateWords: result.duplicates };
}

export function parseImportJson(data: unknown): ParsedImport {
  if (Array.isArray(data)) return parseRows(data as Record<string, unknown>[]);
  if (!data || typeof data !== "object") throw new Error("文件内容不是有效的数据对象。");
  const row = data as Record<string, unknown>;
  if (Array.isArray(row.logs)) return parseReviewLogs(row);
  if (row.schemaVersion === 2) return parseBackup(row, 2);
  if (row.schemaVersion === 1) return parseBackup(row, 1);
  if (row.words && !Array.isArray(row.words) && typeof row.words === "object" && row.stats) return parseLegacyProgress(row);
  if (Array.isArray(row.words)) return parseRows(row.words as Record<string, unknown>[]);
  throw new Error("无法识别这个 JSON 文件的格式。");
}

export async function parseImportFile(file: File): Promise<ParsedImport> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json")) return parseImportJson(JSON.parse(await file.text()));
  if (!name.endsWith(".xlsx") && !name.endsWith(".xls") && !name.endsWith(".csv")) throw new Error("只支持 JSON、Excel 和 CSV 文件。");
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return parseRows(XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" }));
}

export function snapshotCard(card: Card): CardSnapshot {
  return {
    state: card.state,
    stability: Number(card.stability || 0),
    difficulty: Number(card.difficulty || 5),
    dueAt: validDate(card.due),
    lastReviewAt: card.last_review ? validDate(card.last_review) : undefined,
    reviewCount: Number(card.reps || 0),
    wrongCount: Number(card.lapses || 0),
    correctCount: Math.max(0, Number(card.reps || 0) - Number(card.lapses || 0)),
  };
}

export function createBackupV2(input: { account?: BackupV2["account"]; settings?: BackupV2["settings"]; words: Word[]; cards: StoredCard[]; reviews: StoredReview[] }): BackupV2 {
  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    account: input.account,
    settings: input.settings,
    words: input.words,
    cards: input.cards.map(row => ({ wordId: row.wordId, card: snapshotCard(row.card) })),
    reviews: input.reviews.map(row => ({ sourceId: row.id, sourceWordId: row.wordId, reviewedAt: validDate(row.reviewedAt), rating: row.rating as Rating, card: snapshotCard(row.card) })),
  };
}
