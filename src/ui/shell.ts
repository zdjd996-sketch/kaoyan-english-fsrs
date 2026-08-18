import { renderNav } from "./nav";
import { appHref } from "../services/router";

export type UserLabel = { nickname: string; email?: string };

export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  }[character]!));
}

export function pageShell(options: {
  active: "/" | "/vocabularies" | "/history" | "/settings";
  title: string;
  subtitle: string;
  user?: UserLabel | null;
  body: string;
  className?: string;
}) {
  return `<div class="app-shell ${options.className || ""}">
    <header class="app-header">
      <a class="app-brand" href="${appHref("/")}">
        <span class="app-brand-mark">E</span>
        <span><strong>考研英语核心词</strong><small>FSRS-6 智能学习系统</small></span>
      </a>
      ${renderNav(options.active, options.user?.nickname)}
    </header>
    <main class="page-main">
      <div class="page-title-row"><div><span class="page-eyebrow">${escapeHtml(options.title)}</span><h1>${escapeHtml(options.title)}</h1><p>${escapeHtml(options.subtitle)}</p></div><span class="sync-pill" data-sync-status data-state="synced">云端已同步</span></div>
      ${options.body}
    </main>
  </div>`;
}

export function loadingPage(message = "正在加载学习数据...") {
  return `<div class="screen-state loading-state"><span class="loading-ring"></span><p>${escapeHtml(message)}</p></div>`;
}

export function emptyState(title: string, message: string, action = "") {
  return `<div class="screen-state"><span class="state-mark">-</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p>${action}</div>`;
}
