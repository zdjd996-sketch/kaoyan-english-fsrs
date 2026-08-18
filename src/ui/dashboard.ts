import { getAccount } from "../services/account";
import { apiRequest } from "../services/api";
import { appHref } from "../services/router";
import { syncStudyData } from "../services/sync";
import { setSyncStatus } from "./feedback";
import { emptyState, pageShell } from "./shell";

type Overview = { totalWords: number; learnedWords: number; reviewedWords: number; masteredWords: number; remainingWords: number; progressPercent: number };
type StudyTime = { todaySeconds: number; totalSeconds: number; activeSessionId?: string | null };
type TodayProgress = { mandatoryTotal: number; mandatoryCompleted: number; selfTotal: number; selfCompleted: number; newQuota: number; newCompleted: number; reviewRemaining?: number };
type DashboardSummary = { overview: Overview; time: StudyTime; today: TodayProgress; activeDays: number };

function formatDuration(seconds: number) {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时${minutes % 60 ? ` ${minutes % 60} 分钟` : ""}`;
}

function stat(label: string, value: number) {
  return `<div class="overview-stat"><strong>${value.toLocaleString()}</strong><span>${label}</span></div>`;
}

function savedSessionRoute(userId: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(`study-session-v1:${userId}`) || "null") as { mode?: string; index?: number; queueIds?: string[] } | null;
    if (!saved?.mode || !saved.queueIds?.length || Number(saved.index) >= saved.queueIds.length) return null;
    const route = saved.mode === "mandatory" ? "/study/review" : saved.mode === "self" ? "/study/self" : "/study/new";
    return { route, remaining: saved.queueIds.length - Number(saved.index || 0) };
  } catch { return null; }
}

export async function mountDashboard(root: HTMLElement) {
  try {
    const [summary, user] = await Promise.all([apiRequest<DashboardSummary>("/study/dashboard-summary"), getAccount()]);
    const { overview, time, today, activeDays } = summary;
    const reviewRemaining = Math.max(0, today.reviewRemaining ?? today.mandatoryTotal - today.mandatoryCompleted);
    const reviewRequired = reviewRemaining > 0;
    const newRemaining = Math.max(0, today.newQuota - today.newCompleted);
    const saved = savedSessionRoute(user.id);
    const body = `${saved ? `<section class="resume-strip"><div><strong>继续上次学习</strong><span>还有 ${saved.remaining} 项未完成</span></div><a class="button primary-button" href="${appHref(saved.route)}">继续</a></section>` : ""}
      <div class="dashboard-grid"><div class="dashboard-main">
        <section class="panel"><div class="panel-title"><div><span class="section-kicker">总进度</span><strong>核心词掌握情况</strong></div><span>${overview.learnedWords} / ${overview.totalWords}</span></div>
          ${overview.totalWords ? `<div class="progress-summary"><div class="progress-ring" style="--value:${Math.min(100, overview.progressPercent)}"><span>${Math.round(overview.progressPercent)}%</span></div><div class="progress-details"><h2>已学习 ${overview.learnedWords} 个词</h2><p>继续完成每日复习，FSRS 会按记忆状态安排下一次出现。</p><div class="progress-track"><span style="width:${Math.min(100, overview.progressPercent)}%"></span></div></div></div><div class="overview-stats">${stat("总词数", overview.totalWords)}${stat("已学习", overview.learnedWords)}${stat("已复习", overview.reviewedWords)}${stat("已掌握", overview.masteredWords)}${stat("未学习", overview.remainingWords)}</div>` : emptyState("还没有可学习的词", "请先在“我的词库”中启用或导入词库。", `<a class="button primary-button" href="${appHref("/vocabularies")}">管理词库</a>`) }
        </section>
        <section class="panel"><div class="panel-title"><div><span class="section-kicker">今日安排</span><strong>按顺序完成</strong></div></div><div class="study-mode-list">
          <a class="study-mode review" href="${appHref("/study/review")}"><span class="study-mode-icon">复</span><span class="study-mode-copy"><strong>${reviewRequired ? "先完成今日复习" : "今日复习已完成"}</strong><span>${reviewRequired ? `还有 ${reviewRemaining} 项待复习` : `${today.mandatoryCompleted} 项已完成`}</span></span><span class="study-mode-value">${today.mandatoryCompleted}/${today.mandatoryTotal}</span></a>
          ${reviewRequired || newRemaining === 0 ? `<div class="study-mode ${reviewRequired ? "locked" : ""}" aria-disabled="true"><span class="study-mode-icon">新</span><span class="study-mode-copy"><strong>学习新词</strong><span>${reviewRequired ? "完成今日复习后解锁" : "今日新词已完成"}</span></span><span class="study-mode-value">${today.newCompleted}/${today.newQuota}</span></div>` : `<a class="study-mode" href="${appHref("/study/new")}"><span class="study-mode-icon">新</span><span class="study-mode-copy"><strong>学习新词</strong><span>今天还可学习 ${newRemaining} 个词</span></span><span class="study-mode-value">${today.newCompleted}/${today.newQuota}</span></a>`}
          <a class="study-mode self" href="${appHref("/study/self")}"><span class="study-mode-icon">自</span><span class="study-mode-copy"><strong>自主复习</strong><span>复习当前已到期的学习卡片</span></span><span class="study-mode-value">${today.selfCompleted} 次</span></a>
        </div></section>
      </div><aside class="dashboard-side"><section class="panel"><div class="panel-title"><div><span class="section-kicker">学习统计</span><strong>时间与坚持</strong></div></div><div class="metric-list"><div class="metric-row"><span>今日时长</span><strong>${formatDuration(time.todaySeconds)}</strong></div><div class="metric-row"><span>累计时长</span><strong>${formatDuration(time.totalSeconds)}</strong></div><div class="metric-row"><span>活跃天数</span><strong>${activeDays} 天</strong></div><div class="metric-row"><span>今日新词</span><strong>${today.newCompleted} 个</strong></div><div class="metric-row"><span>今日复习</span><strong>${today.mandatoryCompleted + today.selfCompleted} 次</strong></div></div></section></aside></div>`;
    root.innerHTML = pageShell({ active: "/", title: `晚上好，${user.nickname}`, subtitle: "先完成到期复习，再开始今天的新词。", user, body, className: "dashboard-page" });
    setSyncStatus(navigator.onLine ? "pending" : "offline", navigator.onLine ? "正在同步" : "本地记录会在联网后上传");
    if (navigator.onLine) void syncStudyData().then(result => setSyncStatus("synced", result.uploaded ? `上传 ${result.uploaded} 条` : "已是最新")).catch(() => setSyncStatus("error", "稍后自动重试"));
  } catch (error) {
    root.innerHTML = `<main class="fatal-page"><h1>学习数据加载失败</h1><p>${error instanceof Error ? error.message : "请刷新页面后重试。"}</p><a href="${appHref("/")}">重新加载</a></main>`;
  }
}
