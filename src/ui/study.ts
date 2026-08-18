import "./study.css";
import { Rating, review } from "../fsrs/adapter";
import type { Grade } from "../fsrs/adapter";
import { store } from "../db/db";
import { getAccount } from "../services/account";
import { API_BASE_URL, apiRequest } from "../services/api";
import { getExamExamples, highlightExample } from "../services/examples";
import { speakWord } from "../services/pronunciation";
import { appHref } from "../services/router";
import { clearStudySession, loadStudySession, saveStudySession, type StudyMode } from "../services/studySession";
import { buildStudyOptions, directionFor, type QuestionDirection as Direction, type StudyOption } from "../services/studyQuestion";
import { submitReviewToServer, syncStudyData } from "../services/sync";
import { showToast } from "./feedback";
import { escapeHtml } from "./shell";

type ServerWord = { id: string; word: string; type?: string; meaning: string; category?: string; source?: string };
type ServerCard = { wordId: string; state: string; stability: number; difficulty: number; dueAt: string; lastReviewAt?: string | null; correctCount: number; wrongCount: number; reviewCount: number };
type TodayProgress = { mandatoryTotal: number; mandatoryCompleted: number; reviewRemaining?: number; newQuota: number; newCompleted: number };
type NewQueue = { newUnlocked: boolean; mandatoryRemaining: number; words: ServerWord[] };
type ReviewQueue = { words: Array<ServerWord & { card: ServerCard }> };
type SelfQueue = { words: Array<ServerWord & { card: ServerCard }> };
type Item = { word: ServerWord; card?: ServerCard };
type Settings = { soundEnabled: boolean; autoPlayExample: boolean };

const RATINGS: Array<{ value: Grade; title: string; detail: string; className: string }> = [
  { value: Rating.Again, title: "重来", detail: "完全忘记", className: "again" },
  { value: Rating.Hard, title: "困难", detail: "勉强想起", className: "hard" },
  { value: Rating.Good, title: "良好", detail: "正常记住", className: "good" },
  { value: Rating.Easy, title: "简单", detail: "非常轻松", className: "easy" },
];

function modeCopy(mode: StudyMode) {
  if (mode === "new") return { title: "学习新词", label: "新词", description: "用选择题建立记忆，再按真实感受评分" };
  if (mode === "mandatory") return { title: "今日复习", label: "必做复习", description: "完成今天到期的 FSRS 复习" };
  return { title: "自主复习", label: "自主复习", description: "复习当前已经到期的学习卡片" };
}

async function loadQueue(mode: StudyMode) {
  await syncStudyData().catch(() => undefined);
  if (mode === "new") {
    const queue = await apiRequest<NewQueue>("/study/new-queue");
    if (!queue.newUnlocked) throw new Error(`今天还有 ${queue.mandatoryRemaining} 项必做复习，请先完成复习。`);
    return queue.words.map(word => ({ word } as Item));
  }
  if (mode === "mandatory") {
    const queue = await apiRequest<ReviewQueue>("/study/review-queue");
    return queue.words.map(word => ({ word, card: word.card }));
  }
  const queue = await apiRequest<SelfQueue>("/study/self-queue");
  return queue.words.map(word => ({ word, card: word.card }));
}

async function stopServerSession(sessionId: string) {
  try {
    await fetch(`${API_BASE_URL}/study/session/${encodeURIComponent(sessionId)}/stop`, { method: "POST", credentials: "include", keepalive: true });
  } catch { /* The next session start also closes a stale server session. */ }
}

function fsrsMeta(item: Item) {
  if (!item.card) return `<span>首次学习</span>`;
  const stability = item.card.stability < 1 ? `${Math.round(item.card.stability * 24)} 小时` : `${Math.round(item.card.stability * 10) / 10} 天`;
  const due = new Date(item.card.dueAt);
  const state = { new: "新卡", learning: "学习中", review: "复习中", relearning: "重学中" }[item.card.state.toLowerCase()] || item.card.state;
  return `<span>${escapeHtml(state)}</span><span>稳定性 ${stability}</span><span>难度 ${item.card.difficulty.toFixed(1)}</span><span>${due.getTime() <= Date.now() ? "已到期" : `下次 ${due.toLocaleDateString("zh-CN")}`}</span>`;
}

function renderExamples(container: HTMLElement, word: ServerWord) {
  container.innerHTML = `<div class="example-loading"><span class="loading-ring"></span>正在匹配真题例句...</div>`;
  void getExamExamples(word.word).then(examples => {
    if (!examples.length) { container.innerHTML = `<p class="example-empty">暂时没有匹配的真题例句。</p>`; return; }
    container.innerHTML = examples.map(example => `<article class="study-example"><p>${highlightExample(example.sentence, word.word).map(part => part.highlighted ? `<mark>${escapeHtml(part.text)}</mark>` : escapeHtml(part.text)).join("")}</p>${example.translation ? `<span>${escapeHtml(example.translation)}</span>` : ""}</article>`).join("");
  }).catch(() => { container.innerHTML = `<p class="example-empty">真题例句加载失败，可以继续学习。</p>`; });
}

export async function mountStudy(root: HTMLElement, mode: StudyMode) {
  const copy = modeCopy(mode);
  root.innerHTML = `<main class="study-page"><div class="study-loading"><span class="loading-ring"></span><p>正在准备${copy.title}...</p></div></main>`;
  try {
    const [progress, account, settings, items, available] = await Promise.all([
      apiRequest<TodayProgress>("/study/today/progress"),
      getAccount(),
      apiRequest<Settings>("/settings"),
      loadQueue(mode),
      apiRequest<{ words: ServerWord[] }>("/study/available"),
    ]);
    const reviewRemaining = Math.max(0, progress.reviewRemaining ?? progress.mandatoryTotal - progress.mandatoryCompleted);
    if (mode === "new" && reviewRemaining > 0) {
      root.innerHTML = `<main class="study-page"><section class="study-message"><span class="section-kicker">今日顺序</span><h1>请先完成今日复习</h1><p>还有 ${reviewRemaining} 项必做复习未完成。</p><a class="button primary-button" href="${appHref("/study/review")}">开始复习</a></section></main>`;
      return;
    }
    if (!items.length) {
      root.innerHTML = `<main class="study-page"><section class="study-message"><span class="section-kicker">${copy.label}</span><h1>当前任务已完成</h1><p>这里暂时没有需要学习的单词。</p><a class="button primary-button" href="${appHref("/")}">返回首页</a></section></main>`;
      return;
    }

    const originalIds = items.map(item => item.word.id);
    const itemById = new Map(items.map(item => [item.word.id, item]));
    for (const word of available.words) if (!itemById.has(word.id)) itemById.set(word.id, { word });
    const restored = loadStudySession(account.id, mode, originalIds);
    let position = restored?.index || 0;
    let retryIds = (restored?.retryIds || []).filter(id => itemById.has(id));
    let retryAttempts = new Map<string, number>();
    let baseElapsed = restored?.elapsedMs || 0;
    const startedAt = Date.now();
    let answer: { selectedId: string; correct: boolean } | null = null;
    let options: StudyOption[] = [];
    let direction: Direction = "en2cn";
    let ratingBusy = false;
    let correctAnswers = 0;
    let wrongAnswers = 0;
    const ratingCounts = new Map<number, number>();
    const serverSession = await apiRequest<{ sessionId: string }>("/study/session/start", { method: "POST", body: JSON.stringify({ mode }) });
    let serverStopped = false;
    let timer: number | undefined;

    const elapsed = () => baseElapsed + Date.now() - startedAt;
    const save = () => saveStudySession(account.id, { version: 1, mode, queueIds: originalIds, index: position, retryIds, startedAt, elapsedMs: elapsed() });
    const stop = async () => { if (serverStopped) return; serverStopped = true; window.clearInterval(timer); await stopServerSession(serverSession.sessionId); };
    const onPageHide = () => { save(); void stop(); };
    window.addEventListener("pagehide", onPageHide, { once: true });

    const current = () => position < items.length ? { item: items[position], retry: false } : retryIds.length ? { item: itemById.get(retryIds[0])!, retry: true } : null;
    const progressValue = () => Math.min(100, Math.round((position / items.length) * 100));

    const bindPronunciation = () => root.querySelector<HTMLButtonElement>("[data-speak]")?.addEventListener("click", event => {
      const button = event.currentTarget as HTMLButtonElement;
      const row = current(); if (!row) return;
      speakWord(row.item.word.word, speaking => { button.classList.toggle("speaking", speaking); button.textContent = speaking ? "播放中" : "发音"; });
    });

    const bindExample = () => root.querySelector<HTMLButtonElement>("[data-show-example]")?.addEventListener("click", event => {
      const button = event.currentTarget as HTMLButtonElement;
      const slot = root.querySelector<HTMLElement>("[data-example-slot]");
      const row = current();
      if (!slot || !row) return;
      button.hidden = true;
      renderExamples(slot, row.item.word);
    });

    const renderComplete = async () => {
      clearStudySession(account.id);
      await stop();
      window.removeEventListener("pagehide", onPageHide);
      const minutes = Math.max(1, Math.round(elapsed() / 60000));
      const totalRated = [...ratingCounts.values()].reduce((sum, value) => sum + value, 0);
      root.innerHTML = `<main class="study-page"><section class="study-finish"><div class="finish-mark">✓</div><span class="section-kicker">${copy.label}完成</span><h1>本次学习完成</h1><p>已完成 ${items.length} 个单词，用时 ${minutes} 分钟。</p><div class="finish-grid">${RATINGS.map(rating => `<div><strong>${ratingCounts.get(rating.value) || 0}</strong><span>${rating.title}</span></div>`).join("")}</div><div class="finish-lines"><div><span>FSRS 记录</span><strong>${totalRated} 条</strong></div><div><span>选择题正确</span><strong>${correctAnswers}</strong></div><div><span>选择题错误</span><strong>${wrongAnswers}</strong></div></div><div class="finish-actions"><a class="button primary-button" href="${appHref("/")}">返回首页</a><a class="button" href="${appHref("/history")}">查看历史</a></div></section></main>`;
    };

    const render = () => {
      const row = current();
      if (!row) { void renderComplete(); return; }
      const { item, retry } = row;
      direction = directionFor(item.word.id, position + (retry ? retryAttempts.get(item.word.id) || 0 : 0));
      options = buildStudyOptions(item.word, available.words.length ? available.words : items.map(value => value.word), direction);
      answer = null;
      const question = direction === "cn2en" ? item.word.meaning : item.word.word;
      const questionHint = direction === "cn2en" ? "选择正确的英文单词" : "选择正确的中文释义";
      const currentNumber = Math.min(position + 1, items.length);
      root.innerHTML = `<main class="study-page"><header class="study-topbar"><a href="${appHref("/")}" class="study-back" data-exit aria-label="返回首页">←</a><div class="study-heading"><strong>${copy.title}</strong><span>${copy.description}</span></div><div class="study-session-count">${currentNumber} / ${items.length}</div><div class="study-timer" data-timer>0:00</div></header><div class="study-session-track"><span style="width:${progressValue()}%"></span></div><section class="study-card"><div class="study-card-meta"><span>${retry ? "错题重测" : copy.label}</span><div>${fsrsMeta(item)}</div></div><div class="study-question"><p>${questionHint}</p><h1>${escapeHtml(question)}</h1>${direction === "en2cn" && item.word.type ? `<span>${escapeHtml(item.word.type)}</span>` : ""}${direction === "en2cn" ? `<button type="button" class="speak-button" data-speak>发音</button>` : ""}</div><button type="button" class="reveal-counterpart" data-reveal-options>${direction === "cn2en" ? "查看选项释义" : "查看选项英文"}</button><div class="study-options">${options.map((option, index) => `<button type="button" data-option="${option.id}"><span>${String.fromCharCode(65 + index)}</span><div><strong>${escapeHtml(option.label)}</strong><small>${escapeHtml(option.counterpart)}</small></div></button>`).join("")}</div><div data-result></div></section><p class="study-footnote">进度会保存到本机，评分记录会同步到当前账号</p></main>`;
      root.querySelector("[data-exit]")?.addEventListener("click", event => { if (!window.confirm("确定退出本次学习吗？当前进度会保留。")) event.preventDefault(); else save(); });
      root.querySelector("[data-reveal-options]")?.addEventListener("click", event => {
        root.querySelector(".study-options")?.classList.toggle("show-counterpart");
        const button = event.currentTarget as HTMLButtonElement;
        button.textContent = root.querySelector(".study-options")?.classList.contains("show-counterpart") ? "隐藏提示" : direction === "cn2en" ? "查看选项释义" : "查看选项英文";
      });
      root.querySelectorAll<HTMLButtonElement>("[data-option]").forEach(button => button.addEventListener("click", () => selectOption(button.dataset.option || "")));
      bindPronunciation();
      updateTimer();
      save();
    };

    const renderResult = () => {
      const row = current(); if (!row || !answer) return;
      const { item, retry } = row;
      const answered = answer;
      root.querySelectorAll<HTMLButtonElement>("[data-option]").forEach(button => {
        button.disabled = true;
        button.classList.toggle("correct", button.dataset.option === item.word.id);
        button.classList.toggle("wrong", button.dataset.option === answered.selectedId && !answered.correct);
      });
      const result = root.querySelector<HTMLElement>("[data-result]")!;
      result.innerHTML = `<div class="answer-result ${answer.correct ? "correct" : "wrong"}"><div class="answer-status">${answer.correct ? "回答正确" : "回答错误"}</div><div class="answer-word-row"><div><strong>${escapeHtml(item.word.word)}</strong><span>${escapeHtml(item.word.type || item.word.category || "")}</span></div><button type="button" class="speak-button" data-speak>发音</button></div><p>${escapeHtml(item.word.meaning)}</p><button type="button" class="example-trigger" data-show-example>查看真题例句</button><div class="example-slot" data-example-slot></div></div>${retry ? `<button type="button" class="continue-button primary-button" data-retry-continue>继续</button>` : `<div class="fsrs-rating-panel"><p>请选择这次复习的真实感受</p><div class="fsrs-rating-grid">${RATINGS.map(rating => `<button type="button" class="${rating.className}" data-rating="${rating.value}"><strong>${rating.title}</strong><small>${rating.detail}</small></button>`).join("")}</div></div>`}`;
      bindPronunciation();
      bindExample();
      if (settings.autoPlayExample) root.querySelector<HTMLButtonElement>("[data-show-example]")?.click();
      if (settings.soundEnabled && answer.correct) speakWord(item.word.word);
      root.querySelectorAll<HTMLButtonElement>("[data-rating]").forEach(button => button.addEventListener("click", () => void applyRating(Number(button.dataset.rating) as Grade)));
      root.querySelector<HTMLButtonElement>("[data-retry-continue]")?.addEventListener("click", continueRetry);
      result.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    const selectOption = (selectedId: string) => {
      if (answer) return;
      const row = current(); if (!row) return;
      const correct = selectedId === row.item.word.id;
      answer = { selectedId, correct };
      if (correct) correctAnswers++; else wrongAnswers++;
      renderResult();
    };

    const applyRating = async (rating: Grade) => {
      if (ratingBusy || !answer) return;
      const row = current(); if (!row || row.retry) return;
      ratingBusy = true;
      root.querySelectorAll<HTMLButtonElement>("[data-rating]").forEach(button => button.disabled = true);
      try {
        const result = await review(row.item.word, rating);
        const saved = (await store.getReviews(row.item.word.id)).find(reviewRow => reviewRow.id === result.reviewId);
        if (!saved) throw new Error("学习记录保存失败，请重试");
        saved.reviewType = mode === "new" ? "new" : mode === "mandatory" ? "mandatory" : "self";
        await store.putReview(saved);
        try { await submitReviewToServer(saved); await store.markReviewSynced(saved.id); }
        catch { showToast("评分已保存在本机，联网后会自动同步", "warning", 4200); }
        ratingCounts.set(rating, (ratingCounts.get(rating) || 0) + 1);
        if (!answer.correct && !retryIds.includes(row.item.word.id)) retryIds.push(row.item.word.id);
        position++;
        ratingBusy = false;
        save();
        render();
      } catch (error) {
        ratingBusy = false;
        root.querySelectorAll<HTMLButtonElement>("[data-rating]").forEach(button => button.disabled = false);
        showToast(error instanceof Error ? error.message : "评分保存失败，请重试", "error");
      }
    };

    const continueRetry = () => {
      if (!answer || position < items.length || !retryIds.length) return;
      const id = retryIds.shift()!;
      const attempts = (retryAttempts.get(id) || 0) + 1;
      retryAttempts.set(id, attempts);
      if (!answer.correct && attempts < 2) retryIds.push(id);
      save();
      render();
    };

    const updateTimer = () => {
      const node = root.querySelector<HTMLElement>("[data-timer]");
      if (!node) return;
      const seconds = Math.floor(elapsed() / 1000);
      node.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    };

    timer = window.setInterval(updateTimer, 1000);
    render();
    const keyboard = (event: KeyboardEvent) => {
      if (!document.body.contains(root)) { window.removeEventListener("keydown", keyboard); return; }
      if (!answer && /^[1-4]$/.test(event.key)) root.querySelectorAll<HTMLButtonElement>("[data-option]")[Number(event.key) - 1]?.click();
      else if (answer && root.querySelector("[data-rating]") && /^[1-4]$/.test(event.key)) root.querySelectorAll<HTMLButtonElement>("[data-rating]")[Number(event.key) - 1]?.click();
      else if (answer && event.key === "Enter") root.querySelector<HTMLButtonElement>("[data-retry-continue]")?.click();
    };
    window.addEventListener("keydown", keyboard);
  } catch (error) {
    root.innerHTML = `<main class="study-page"><section class="study-message"><span class="section-kicker">${copy.label}</span><h1>学习内容加载失败</h1><p>${escapeHtml(error instanceof Error ? error.message : "请刷新页面后重试")}</p><a class="button primary-button" href="${appHref("/")}">返回首页</a></section></main>`;
  }
}
