import { store } from "../db/db";
import { getAccount } from "../services/account";
import { apiRequest, updateAccountSettings } from "../services/api";
import { syncStudyData } from "../services/sync";
import { bindDataTransfer } from "./dataTransfer";
import { setSyncStatus, showToast } from "./feedback";
import { emptyState, pageShell } from "./shell";

type Settings = { dailyNewQuota: number; timezone: string; soundEnabled: boolean; autoPlayExample: boolean };
type ReviewQuota = { dailyReviewQuota: number };
const QUOTAS = [50, 100, 150, 200, 250, 300];

function quotaOptions(selected: number) {
  return QUOTAS.map(value => `<option value="${value}" ${selected === value ? "selected" : ""}>${value} 个</option>`).join("");
}

export async function mountSettings(root: HTMLElement) {
  try {
    const [settings, reviewQuota, user] = await Promise.all([apiRequest<Settings>("/settings"), apiRequest<ReviewQuota>("/settings/review-quota"), getAccount()]);
    const body = `<section class="panel"><div class="settings-title"><strong>每日学习计划</strong><span>修改后保存到当前账号</span></div>
      <label class="setting-row"><div><strong>每日新词</strong><small>完成到期复习后解锁</small></div><select id="daily-new-quota">${quotaOptions(settings.dailyNewQuota)}</select></label>
      <label class="setting-row"><div><strong>每日复习上限</strong><small>优先安排当前到期的学习卡片</small></div><select id="daily-review-quota">${quotaOptions(reviewQuota.dailyReviewQuota)}</select></label>
      <label class="setting-row"><div><strong>时区</strong><small>用于每日任务和历史记录的日期边界</small></div><select id="timezone"><option value="Asia/Shanghai" ${settings.timezone === "Asia/Shanghai" ? "selected" : ""}>Asia/Shanghai</option><option value="Asia/Singapore" ${settings.timezone === "Asia/Singapore" ? "selected" : ""}>Asia/Singapore</option><option value="UTC" ${settings.timezone === "UTC" ? "selected" : ""}>UTC</option></select></label>
      <label class="setting-row"><div><strong>单词发音</strong><small>答对后自动朗读当前单词</small></div><input id="sound-enabled" type="checkbox" ${settings.soundEnabled ? "checked" : ""}></label>
      <label class="setting-row"><div><strong>自动显示真题例句</strong><small>作答后展开匹配的真题语境</small></div><input id="auto-play-example" type="checkbox" ${settings.autoPlayExample ? "checked" : ""}></label>
      <div class="settings-actions"><button type="button" class="primary-button" id="save-settings">保存设置</button><span id="settings-status" role="status"></span></div>
    </section>
    <section class="panel data-transfer-panel"><div class="panel-title"><div><span class="section-kicker">数据迁移</span><strong>导入与导出</strong><p>支持 V3 旧版进度、V1/V2 备份、复习日志、JSON、Excel 和 CSV。</p></div></div><div class="data-action-grid"><label class="data-action-button"><strong>导入并合并</strong><span>先预览，再写入当前账号</span><input data-import-file type="file" accept=".json,.xlsx,.xls,.csv" hidden></label><button type="button" data-export-backup><strong>完整账号备份</strong><span>词汇、卡片、记录与设置</span></button><button type="button" data-export-vocabulary><strong>导出词表 Excel</strong><span>可修改后重新导入</span></button><button type="button" data-export-reviews><strong>导出复习日志</strong><span>评分与复习时间记录</span></button></div></section>
    <section class="panel"><div class="panel-title"><div><span class="section-kicker">本机数据</span><strong>重建本机缓存</strong><p>只清除这台设备的卡片和复习缓存，随后从云端重新下载，不会删除账号数据。</p></div></div><button type="button" id="rebuild-cache">从云端重新同步</button></section>`;
    root.innerHTML = pageShell({ active: "/settings", title: "设置", subtitle: `${user.email} · 设置和学习数据会同步到你的账号。`, user, body, className: "settings-page" });
    bindDataTransfer(root, () => mountSettings(root));
    root.querySelector<HTMLButtonElement>("#save-settings")?.addEventListener("click", async event => {
      const button = event.currentTarget as HTMLButtonElement;
      const status = root.querySelector<HTMLElement>("#settings-status")!;
      button.disabled = true; status.textContent = "正在保存...";
      const dailyNewQuota = Number(root.querySelector<HTMLSelectElement>("#daily-new-quota")!.value);
      const dailyReviewQuota = Number(root.querySelector<HTMLSelectElement>("#daily-review-quota")!.value);
      try {
        await Promise.all([
          updateAccountSettings<Settings>({ dailyNewQuota, timezone: root.querySelector<HTMLSelectElement>("#timezone")!.value, soundEnabled: root.querySelector<HTMLInputElement>("#sound-enabled")!.checked, autoPlayExample: root.querySelector<HTMLInputElement>("#auto-play-example")!.checked }),
          apiRequest("/settings/review-quota", { method: "PUT", body: JSON.stringify({ dailyReviewQuota }) }),
        ]);
        localStorage.setItem("daily-new-quota", String(dailyNewQuota));
        status.textContent = "已保存"; showToast("设置已同步到云端", "success");
      } catch (error) { status.textContent = "保存失败"; showToast(error instanceof Error ? error.message : "设置保存失败", "error"); }
      finally { button.disabled = false; }
    });
    root.querySelector<HTMLButtonElement>("#rebuild-cache")?.addEventListener("click", async event => {
      const button = event.currentTarget as HTMLButtonElement; button.disabled = true; button.textContent = "正在同步..."; setSyncStatus("pending");
      try { await store.clearStudyState(); const result = await syncStudyData(); setSyncStatus("synced", `${result.cards} 张卡片`); showToast("本机缓存已从云端重建", "success"); }
      catch { setSyncStatus("error"); showToast("云端同步失败，本机数据未完整恢复", "error"); }
      finally { button.disabled = false; button.textContent = "从云端重新同步"; }
    });
  } catch (error) {
    root.innerHTML = pageShell({ active: "/settings", title: "设置", subtitle: "管理账号学习计划。", body: emptyState("暂时无法读取设置", error instanceof Error ? error.message : "请登录后重试。") });
  }
}
