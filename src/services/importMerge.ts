import { State, type Card, type ReviewLog } from "ts-fsrs";
import { store } from "../db/db";
import type { StoredReview, Word } from "../types";
import { getAccount } from "./account";
import { apiRequest, updateAccountSettings } from "./api";
import type { CardSnapshot, ParsedImport } from "./backupCodec";
import { normalizeWordKey } from "./backupCodec";
import { syncStudyData } from "./sync";

type ServerCard = { wordId: string; state: string; stability: number; difficulty: number; dueAt: string; lastReviewAt?: string | null; correctCount: number; wrongCount: number; reviewCount: number };
type SyncData = { cards: ServerCard[]; reviews: Array<{ id: string; wordId: string }> };
type ImportResponse = { id: string; inserted: number; updated: number; linked: number; words: Word[] };

export type ImportPreview = { validWords: number; duplicateWords: number; skipped: number; cards: number; reviews: number; duplicateReviews: number; conflicts: number; ignored: number };
export type ImportResult = ImportPreview & { vocabularyId?: string; importedReviews: number; importedCards: number; settingsApplied: number };

function hash(value: string) {
  let current = 2166136261;
  for (let index = 0; index < value.length; index++) { current ^= value.charCodeAt(index); current = Math.imul(current, 16777619); }
  return (current >>> 0).toString(16).padStart(8, "0");
}

function stableReviewId(accountId: string, row: ParsedImport["reviews"][number]) {
  const source = `${accountId}|${row.sourceId || ""}|${row.sourceWordId || row.word || ""}|${row.reviewedAt}|${row.rating}`;
  return `imp-${hash(source)}-${hash(source + "a")}-${hash(source + "b")}`;
}

function stateToServer(state: string | number) {
  if (typeof state === "string" && ["new", "learning", "review", "relearning"].includes(state.toLowerCase())) return state.toLowerCase();
  if (Number(state) === State.Learning) return "learning";
  if (Number(state) === State.Review) return "review";
  if (Number(state) === State.Relearning) return "relearning";
  return "new";
}

function stateToLocal(state: string | number): Card["state"] {
  const value = stateToServer(state);
  if (value === "learning") return State.Learning;
  if (value === "review") return State.Review;
  if (value === "relearning") return State.Relearning;
  return State.New;
}

function localCard(snapshot: CardSnapshot): Card {
  return {
    state: stateToLocal(snapshot.state),
    stability: snapshot.stability,
    difficulty: snapshot.difficulty,
    due: new Date(snapshot.dueAt),
    last_review: snapshot.lastReviewAt ? new Date(snapshot.lastReviewAt) : undefined,
    reps: snapshot.reviewCount,
    lapses: snapshot.wrongCount,
    learning_steps: 0,
  } as Card;
}

function cardPayload(snapshot: CardSnapshot) {
  return { state: stateToServer(snapshot.state), stability: snapshot.stability, difficulty: snapshot.difficulty, dueAt: snapshot.dueAt, lastReviewAt: snapshot.lastReviewAt, reviewCount: snapshot.reviewCount, wrongCount: snapshot.wrongCount, correctCount: snapshot.correctCount };
}

async function getSyncData() {
  await syncStudyData().catch(() => undefined);
  return apiRequest<SyncData>("/sync/study");
}

export async function previewAccountImport(parsed: ParsedImport): Promise<ImportPreview> {
  const account = await getAccount();
  const sync = await getSyncData();
  const ids = new Set(sync.reviews.map(row => row.id));
  const duplicateReviews = parsed.reviews.filter(row => ids.has(stableReviewId(account.id, row))).length;
  const cardWords = new Set(sync.cards.map(row => row.wordId));
  const conflicts = parsed.cards.filter(row => row.sourceWordId && cardWords.has(row.sourceWordId)).length;
  return { validWords: parsed.words.length, duplicateWords: parsed.duplicateWords, skipped: Math.max(0, parsed.sourceRows - parsed.words.length - parsed.duplicateWords), cards: parsed.cards.length, reviews: parsed.reviews.length, duplicateReviews, conflicts, ignored: parsed.ignored };
}

export async function mergeAccountImport(parsed: ParsedImport, importName: string): Promise<ImportResult> {
  const account = await getAccount();
  const before = await getSyncData();
  const preview = await previewAccountImport(parsed);
  let vocabularyId: string | undefined;
  const canonicalBySource = new Map<string, Word>();
  const canonicalByWord = new Map<string, Word>();

  if (parsed.words.length) {
    const response = await apiRequest<ImportResponse>("/vocabularies/import", { method: "POST", body: JSON.stringify({ name: importName || "导入数据", words: parsed.words }) });
    vocabularyId = response.id;
    response.words.forEach(word => {
      canonicalByWord.set(normalizeWordKey(word.word), word);
    });
    parsed.words.forEach(source => {
      const target = canonicalByWord.get(normalizeWordKey(source.word));
      if (source.id && target) canonicalBySource.set(source.id, target);
    });
    for (const word of response.words) await store.putWord(word);
  }

  const resolveWord = (sourceWordId?: string, word?: string) => canonicalBySource.get(sourceWordId || "") || canonicalByWord.get(normalizeWordKey(word));
  const knownReviewIds = new Set(before.reviews.map(row => row.id));
  const reviewedTargetIds = new Set<string>();
  let importedReviews = 0;
  for (const row of parsed.reviews.slice().sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))) {
    const target = resolveWord(row.sourceWordId, row.word);
    if (!target?.id) continue;
    reviewedTargetIds.add(target.id);
    const id = stableReviewId(account.id, row);
    if (knownReviewIds.has(id)) continue;
    const snapshot = row.card || { state: "review", stability: 0, difficulty: 5, dueAt: row.reviewedAt, lastReviewAt: row.reviewedAt, reviewCount: 1, wrongCount: row.rating === 1 ? 1 : 0, correctCount: row.rating === 1 ? 0 : 1 };
    const result = await apiRequest<{ duplicate?: boolean }>("/reviews", { method: "POST", body: JSON.stringify({ reviewId: id, wordId: target.id, rating: row.rating, reviewType: "review", reviewedAt: row.reviewedAt, card: cardPayload(snapshot) }) });
    const stored: StoredReview = { id, wordId: target.id, reviewedAt: new Date(row.reviewedAt).getTime(), rating: row.rating, log: {} as ReviewLog, card: localCard(snapshot), reviewType: "review", syncedAt: Date.now() };
    await store.putReview(stored);
    await store.putCard({ wordId: target.id, card: stored.card });
    knownReviewIds.add(id);
    if (!result.duplicate) importedReviews++;
  }

  const serverCardByWord = new Map(before.cards.map(card => [card.wordId, card]));
  let importedCards = 0;
  for (const row of parsed.cards) {
    const target = resolveWord(row.sourceWordId, row.word);
    if (!target?.id) continue;
    if (!reviewedTargetIds.has(target.id)) {
      const anchor = { sourceId: `card-${row.sourceWordId || row.word || target.id}`, sourceWordId: row.sourceWordId, word: row.word || target.word, reviewedAt: row.card.lastReviewAt || row.card.dueAt, rating: row.card.wrongCount > row.card.correctCount ? 1 : 3, card: row.card };
      const reviewId = stableReviewId(account.id, anchor);
      if (!knownReviewIds.has(reviewId)) {
        const response = await apiRequest<{ duplicate?: boolean }>("/reviews", { method: "POST", body: JSON.stringify({ reviewId, wordId: target.id, rating: anchor.rating, reviewType: "review", reviewedAt: anchor.reviewedAt, card: cardPayload(row.card) }) });
        const stored: StoredReview = { id: reviewId, wordId: target.id, reviewedAt: new Date(anchor.reviewedAt).getTime(), rating: anchor.rating, log: {} as ReviewLog, card: localCard(row.card), reviewType: "review", syncedAt: Date.now() };
        await store.putReview(stored);
        knownReviewIds.add(reviewId);
        if (!response.duplicate) importedReviews++;
      }
      reviewedTargetIds.add(target.id);
    }
    const server = serverCardByWord.get(target.id);
    const incomingTime = row.card.lastReviewAt ? new Date(row.card.lastReviewAt).getTime() : 0;
    const serverTime = server?.lastReviewAt ? new Date(server.lastReviewAt).getTime() : 0;
    if (server && serverTime > incomingTime) continue;
    await apiRequest(`/cards/${target.id}`, { method: "PUT", body: JSON.stringify(cardPayload(row.card)) });
    await store.putCard({ wordId: target.id, card: localCard(row.card) });
    importedCards++;
  }

  let settingsApplied = 0;
  if (parsed.settings) {
    const allowed = new Set([50, 100, 150, 200, 250, 300]);
    const quota = parsed.settings.dailyNewQuota === 80 ? 100 : parsed.settings.dailyNewQuota;
    const settings = { ...parsed.settings, dailyNewQuota: quota && allowed.has(quota) ? quota : undefined };
    const core = Object.fromEntries(Object.entries(settings).filter(([key, value]) => value !== undefined && key !== "dailyReviewQuota"));
    if (Object.keys(core).length) { await updateAccountSettings(core); settingsApplied++; }
    const reviewQuota = parsed.settings.dailyReviewQuota === 80 ? 100 : parsed.settings.dailyReviewQuota;
    if (reviewQuota && allowed.has(reviewQuota)) { await apiRequest("/settings/review-quota", { method: "PUT", body: JSON.stringify({ dailyReviewQuota: reviewQuota }) }); settingsApplied++; }
  }

  return { ...preview, vocabularyId, importedReviews, importedCards, settingsApplied };
}
