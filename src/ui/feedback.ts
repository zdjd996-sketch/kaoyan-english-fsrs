export type FeedbackTone = "info" | "success" | "warning" | "error";

let toastTimer: number | undefined;

export function showToast(message: string, tone: FeedbackTone = "info", timeout = 3200) {
  const host = document.getElementById("app-feedback");
  if (!host) return;
  window.clearTimeout(toastTimer);
  host.innerHTML = `<div class="app-toast ${tone}" role="status"></div>`;
  const toast = host.querySelector<HTMLElement>(".app-toast");
  if (!toast) return;
  toast.textContent = message;
  requestAnimationFrame(() => toast.classList.add("visible"));
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("visible");
    window.setTimeout(() => { if (host.contains(toast)) toast.remove(); }, 180);
  }, timeout);
}

export function setSyncStatus(status: "synced" | "pending" | "offline" | "error", detail = "") {
  const node = document.querySelector<HTMLElement>("[data-sync-status]");
  if (!node) return;
  const labels = { synced: "云端已同步", pending: "等待同步", offline: "离线使用中", error: "同步失败" };
  node.dataset.state = status;
  node.textContent = detail ? `${labels[status]} · ${detail}` : labels[status];
}
