import "./history.css";
import { getAccount } from "../services/account";
import { getStudyHistory } from "../services/history";
import { emptyState, escapeHtml, pageShell } from "./shell";

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" }).format(date);
}

export async function mountHistory(root: HTMLElement) {
  try {
    const [history, user] = await Promise.all([getStudyHistory(30), getAccount()]);
    const days = history.days.filter(day => day.totalReviews > 0 || day.learnedWords > 0).slice().reverse();
    const body = `<section class="panel" id="history-page"><div class="history-overview"><div class="history-overview-title"><strong>最近 30 天</strong><span>${days.length ? `${days.length} 个学习日` : "还没有学习记录"}</span></div><div class="history-overview-stats"><div><b>${history.activeDays}</b><small>活跃天数</small></div><div><b>${history.totalReviews}</b><small>累计复习</small></div><div><b>${history.streak}</b><small>连续天数</small></div></div></div><div class="history-day-list">${days.map(day => `<article class="history-day-card"><div class="history-day-main"><div class="history-day-date">${escapeHtml(formatDate(day.date))}</div><div class="history-day-summary"><strong>${day.learnedWords} 个新词</strong><span>${day.totalReviews} 次复习</span><span>重来 ${day.again}</span><span>困难 ${day.hard}</span><span>良好 ${day.good}</span><span>简单 ${day.easy}</span></div></div><div class="history-day-progress"><div class="history-day-track"><span style="width:${Math.max(0, Math.min(100, day.accuracy))}%"></span></div><div class="history-day-caption"><span>正确掌握率</span><b>${day.accuracy}%</b></div></div></article>`).join("") || emptyState("还没有学习记录", "完成第一次学习后，这里会按天显示复习与掌握情况。")}</div></section>`;
    root.innerHTML = pageShell({ active: "/history", title: "学习历史", subtitle: "按天查看新词、FSRS 评分和正确掌握率。", user, body, className: "history-page" });
  } catch (error) {
    root.innerHTML = pageShell({ active: "/history", title: "学习历史", subtitle: "按天查看你的学习记录。", body: emptyState("暂时无法读取历史", error instanceof Error ? error.message : "请确认网络连接后重试。") });
  }
}
