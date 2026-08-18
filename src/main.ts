import "./style.css";
import "./ui/ui-polish.css";
import { apiRequest } from "./services/api";
import { appHref, currentRoute, restoreSpaRoute } from "./services/router";
import { escapeHtml } from "./ui/shell";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Missing #app");
const appRoot: HTMLElement = root;

export const appPath = appHref;

async function requireAuth(): Promise<boolean> {
  try {
    const result = await apiRequest<{ user: unknown }>("/auth/me");
    if (result?.user) return true;
  } catch {}
  location.href = appHref("/login");
  return false;
}

async function bootstrap() {
  restoreSpaRoute();
  const path = currentRoute();

  if (path === "/login" || path === "/register") {
    const { mountAuth } = await import("./ui/auth");
    await mountAuth(appRoot, path === "/login" ? "login" : "register");
    return;
  }
  if (!(await requireAuth())) return;
  if (path === "/settings") { const { mountSettings } = await import("./ui/settings"); await mountSettings(appRoot); return; }
  if (path === "/vocabularies") { const { mountVocabularies } = await import("./ui/vocabularies"); await mountVocabularies(appRoot); return; }
  if (path === "/history") { const { mountHistory } = await import("./ui/history"); await mountHistory(appRoot); return; }
  if (path.startsWith("/study/")) {
    const { mountStudy } = await import("./ui/study");
    if (path === "/study/new") await mountStudy(appRoot, "new");
    else if (path === "/study/review") await mountStudy(appRoot, "mandatory");
    else if (path === "/study/self") await mountStudy(appRoot, "self");
    else location.href = appHref("/");
    return;
  }
  const { mountDashboard } = await import("./ui/dashboard");
  await mountDashboard(appRoot);
}

void bootstrap().catch((error) => {
  console.error(error);
  appRoot.innerHTML = `<main class="fatal-page"><h1>应用启动失败</h1><p>${escapeHtml(error instanceof Error ? error.message : "请刷新页面后重试。")}</p><a href="${appHref("/")}">重新加载</a></main>`;
});
