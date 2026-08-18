import { apiRequest } from "../services/api";
import { appHref } from "../services/router";

type AuthResult = { user: { id: string; email: string; nickname: string } };

const ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: "邮箱或密码不正确",
  email_exists: "这个邮箱已经注册",
  invalid_email: "请输入有效邮箱",
  password_too_short: "密码至少需要 8 位",
};

export async function mountAuth(root: HTMLElement, initialMode: "login" | "register" = "login") {
  let mode = initialMode;
  root.innerHTML = `<main class="auth-page">
    <section class="auth-context">
      <a class="auth-context-brand" href="${appHref("/")}"><span>E</span>考研英语核心词</a>
      <div class="auth-context-copy"><p class="section-kicker">FSRS-6</p><h1>把每一次复习，放在更合适的时间。</h1><p>登录后继续你的词库、学习进度和复习安排。</p></div>
      <small>考研英语核心词 · V3</small>
    </section>
    <section class="auth-form-wrap"><div class="auth-card">
      <div class="auth-brand"><h2>${mode === "login" ? "欢迎回来" : "创建学习账号"}</h2><p>使用邮箱保存并同步你的学习数据</p></div>
      <div class="auth-tabs" role="tablist"><button id="login-tab" type="button" class="${mode === "login" ? "active" : ""}">登录</button><button id="register-tab" type="button" class="${mode === "register" ? "active" : ""}">注册</button></div>
      <form id="auth-form" novalidate>
        <label><span>邮箱</span><input id="auth-email" type="email" autocomplete="email" required placeholder="name@example.com"></label>
        <label id="nickname-row" ${mode === "register" ? "" : "hidden"}><span>昵称</span><input id="auth-nickname" type="text" autocomplete="nickname" maxlength="80" placeholder="考研用户"></label>
        <label><span>密码</span><input id="auth-password" type="password" autocomplete="${mode === "login" ? "current-password" : "new-password"}" minlength="8" required placeholder="至少 8 位"></label>
        <button class="auth-submit" type="submit" id="auth-submit">${mode === "login" ? "登录" : "创建账号"}</button>
        <p class="auth-status" id="auth-status" role="status"></p>
      </form>
    </div></section>
  </main>`;

  const form = root.querySelector<HTMLFormElement>("#auth-form")!;
  const status = root.querySelector<HTMLElement>("#auth-status")!;
  const submit = root.querySelector<HTMLButtonElement>("#auth-submit")!;
  const nicknameRow = root.querySelector<HTMLElement>("#nickname-row")!;
  const password = root.querySelector<HTMLInputElement>("#auth-password")!;
  const heading = root.querySelector<HTMLElement>(".auth-brand h2")!;

  const syncMode = (next: "login" | "register") => {
    mode = next;
    root.querySelector("#login-tab")?.classList.toggle("active", mode === "login");
    root.querySelector("#register-tab")?.classList.toggle("active", mode === "register");
    nicknameRow.hidden = mode !== "register";
    password.autocomplete = mode === "login" ? "current-password" : "new-password";
    heading.textContent = mode === "login" ? "欢迎回来" : "创建学习账号";
    submit.textContent = mode === "login" ? "登录" : "创建账号";
    status.textContent = "";
  };
  root.querySelector("#login-tab")?.addEventListener("click", () => syncMode("login"));
  root.querySelector("#register-tab")?.addEventListener("click", () => syncMode("register"));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    status.textContent = "";
    if (!form.reportValidity()) return;
    const email = root.querySelector<HTMLInputElement>("#auth-email")!.value.trim().toLowerCase();
    const nickname = root.querySelector<HTMLInputElement>("#auth-nickname")!.value.trim() || "考研用户";
    submit.disabled = true;
    submit.textContent = mode === "login" ? "正在登录..." : "正在创建...";
    try {
      const body = mode === "login" ? { email, password: password.value } : { email, password: password.value, nickname };
      await apiRequest<AuthResult>(`/auth/${mode}`, { method: "POST", body: JSON.stringify(body) });
      location.href = appHref("/");
    } catch (error) {
      const code = error instanceof Error ? error.message : "auth_failed";
      status.textContent = ERROR_MESSAGES[code] || "操作失败，请稍后重试";
      submit.disabled = false;
      submit.textContent = mode === "login" ? "登录" : "创建账号";
    }
  });
}
