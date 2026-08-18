import { store } from "../db/db";
import type { Word } from "../types";
import { getAccount } from "./account";
import { apiRequest } from "./api";
import { createBackupV2, normalizeWordKey, parseImportFile } from "./backupCodec";
import { mergeAccountImport } from "./importMerge";
import { syncStudyData } from "./sync";

type Settings = { dailyNewQuota: number; timezone: string; soundEnabled: boolean; autoPlayExample: boolean };
type ReviewQuota = { dailyReviewQuota: number };
type AvailableWords = { words: Array<Word & { source?: string }> };

function dateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadJson(data: unknown, filename: string) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }), filename);
}

async function hydrateAccountWords() {
  const available = await apiRequest<AvailableWords>("/study/available");
  for (const word of available.words) await store.putWord(word);
  return store.getWords();
}

export async function exportAccountBackup() {
  const [account, settings, reviewQuota] = await Promise.all([
    getAccount(),
    apiRequest<Settings>("/settings"),
    apiRequest<ReviewQuota>("/settings/review-quota"),
  ]);
  await syncStudyData();
  const [words, cards, reviews] = await Promise.all([hydrateAccountWords(), store.getCards(), store.getReviews()]);
  const backup = createBackupV2({ account, settings: { ...settings, ...reviewQuota }, words, cards, reviews });
  downloadJson(backup, `考研英语_账号备份_${dateKey()}.json`);
  return backup;
}

export async function exportVocabularyExcel() {
  const XLSX = await import("xlsx");
  const words = await hydrateAccountWords();
  const cards = new Map((await store.getCards()).map(row => [row.wordId, row.card]));
  const rows = words.slice().sort((a, b) => a.word.localeCompare(b.word)).map(word => {
    const card = word.id ? cards.get(word.id) : undefined;
    return {
      单词: word.word,
      词性: word.type || "",
      释义: word.meaning || "",
      分类: word.category || "",
      例句: word.example || "",
      状态: card ? String(card.state) : "new",
      稳定性: card?.stability ?? "",
      难度: card?.difficulty ?? "",
      复习次数: card?.reps ?? 0,
      错误次数: card?.lapses ?? 0,
    };
  });
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet["!cols"] = [{ wch: 20 }, { wch: 10 }, { wch: 42 }, { wch: 14 }, { wch: 60 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 12 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "单词表");
  XLSX.writeFile(workbook, `考研英语_单词表_${dateKey()}.xlsx`);
  return rows.length;
}

export async function exportReviewLogs() {
  await syncStudyData();
  const [account, reviews, words] = await Promise.all([getAccount(), store.getReviews(), store.getWords()]);
  const wordById = new Map(words.filter(word => word.id).map(word => [word.id!, word.word]));
  const data = {
    schemaVersion: 2,
    type: "review-log",
    exportedAt: new Date().toISOString(),
    account: { id: account.id, email: account.email, nickname: account.nickname },
    totalLogs: reviews.length,
    logs: reviews.map(review => ({ id: review.id, wordId: review.wordId, word: wordById.get(review.wordId) || "", reviewedAt: new Date(review.reviewedAt).toISOString(), rating: review.rating, reviewType: review.reviewType || "review" })),
  };
  downloadJson(data, `考研英语_复习日志_${dateKey()}.json`);
  return reviews.length;
}

export async function importVocabularyFile(file: File) {
  const parsed = await parseImportFile(file);
  const result = await mergeAccountImport(parsed, file.name.replace(/\.(xlsx|xls|csv|json)$/i, ""));
  return { imported: result.validWords, inserted: result.validWords, updated: 0, sourceRows: parsed.sourceRows, skipped: result.skipped, duplicates: result.duplicateWords, serverVocabularyId: result.vocabularyId, serverSynchronized: true };
}

export async function importWords(words: Word[]) {
  const byWord = new Map<string, Word>();
  for (const word of words) byWord.set(normalizeWordKey(word.word), word);
  for (const word of byWord.values()) await store.putWord(word);
}

export async function exportData() {
  const [words, cards, reviews] = await Promise.all([store.getWords(), store.getCards(), store.getReviews()]);
  return createBackupV2({ words, cards, reviews });
}
