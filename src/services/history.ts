import { apiRequest } from "./api";

export type HistoryDay = {
  date: string;
  totalReviews: number;
  learnedWords: number;
  again: number;
  hard: number;
  good: number;
  easy: number;
  accuracy: number;
};

export type HistoryResponse = {
  days: HistoryDay[];
  streak: number;
  activeDays: number;
  totalReviews: number;
};

export async function getStudyHistory(days = 30): Promise<HistoryResponse> {
  const response = await apiRequest<Omit<HistoryResponse, "days"> & { days: Array<HistoryDay & { reviews?: number; words?: number }> }>(`/history?days=${Math.max(1, Math.min(days, 365))}`);
  return {
    ...response,
    days: response.days.map(day => ({
      ...day,
      totalReviews: Number(day.totalReviews ?? day.reviews ?? 0),
      learnedWords: Number(day.learnedWords ?? day.words ?? 0),
    })),
  };
}
