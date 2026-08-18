import { apiRequest } from "../services/api";
import { setStoreUser } from "../db/db";
import { appHref, navigate } from "../services/router";

const items = [
  ["/", "学习"],
  ["/vocabularies", "我的词库"],
  ["/history", "学习历史"],
  ["/settings", "设置"],
] as const;

let logoutBound = false;

function escapeLabel(value: string) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]!));
}

export function installNavActions() {
  if (logoutBound) return;
  logoutBound = true;
  document.addEventListener("click", async event => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-nav-logout]");
    if (!button) return;
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "退出中…";
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch {
      // Session cleanup below is still required when the network request fails.
    } finally {
      setStoreUser(null);
      navigate("/login");
    }
  });
}

export function renderNav(currentPath: string, userLabel = "") {
  installNavActions();
  return `<div class="app-header-actions"><nav class="product-nav">${items.map(([href, label]) => `<a href="${appHref(href)}" class="${currentPath === href ? "active" : ""}">${label}</a>`).join("")}</nav><div class="account-menu">${userLabel ? `<span>${escapeLabel(userLabel)}</span>` : ""}<button type="button" data-nav-logout>退出</button></div></div>`;
}
