import { getAccount } from "../services/account";
import { apiRequest } from "../services/api";
import { bindDataTransfer } from "./dataTransfer";
import { showToast } from "./feedback";
import { emptyState, escapeHtml, pageShell } from "./shell";

type Vocabulary = { id: string; name: string; kind: string; priority: number; description?: string };
type Selection = { vocabularyId: string; enabled: boolean; priority: number };
type Stats = { wordCount: number; learned: number; due: number; new: number; masteryRate: number };
type Detail = Vocabulary & { wordCount: number; words: Array<{ id: string; word: string; type?: string; meaning: string; category?: string }> };

function transferActions() {
  return `<div class="vocab-actions"><label class="button primary-button">导入文件<input data-import-file type="file" accept=".xlsx,.xls,.csv,.json" hidden></label><button type="button" data-export-vocabulary>导出 Excel</button></div>`;
}

async function openVocabulary(vocabulary: Vocabulary) {
  const dialog = document.createElement("dialog");
  dialog.className = "data-dialog vocab-dialog";
  dialog.innerHTML = `<div class="dialog-loading"><span class="loading-ring"></span><p>正在加载词库...</p></div>`;
  document.body.append(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
  try {
    const detail = await apiRequest<Detail>(`/vocabularies/${vocabulary.id}`);
    const renderRows = (query = "") => {
      const normalized = query.trim().toLowerCase();
      const rows = detail.words.filter(word => !normalized || word.word.toLowerCase().includes(normalized) || word.meaning.toLowerCase().includes(normalized));
      const list = dialog.querySelector<HTMLElement>("[data-vocab-words]");
      if (list) list.innerHTML = rows.map(word => `<div class="vocab-word-row"><div><strong>${escapeHtml(word.word)}</strong><span>${escapeHtml(word.type || word.category || "")}</span></div><p>${escapeHtml(word.meaning)}</p></div>`).join("") || `<p class="dialog-note">没有匹配的单词。</p>`;
      const count = dialog.querySelector<HTMLElement>("[data-word-count]");
      if (count) count.textContent = `${rows.length} / ${detail.wordCount}`;
    };
    dialog.innerHTML = `<div class="dialog-head"><div><strong>${escapeHtml(detail.name)}</strong><span data-word-count>${detail.wordCount} 个词</span></div><button type="button" data-close aria-label="关闭">×</button></div><input class="dialog-search" type="search" placeholder="搜索单词或释义" aria-label="搜索词库"><div class="vocab-word-list" data-vocab-words></div>`;
    dialog.querySelector("[data-close]")?.addEventListener("click", () => { dialog.close(); dialog.remove(); });
    dialog.querySelector<HTMLInputElement>(".dialog-search")?.addEventListener("input", event => renderRows((event.currentTarget as HTMLInputElement).value));
    renderRows();
  } catch (error) {
    dialog.innerHTML = `<div class="dialog-head"><div><strong>词库加载失败</strong></div><button type="button" data-close aria-label="关闭">×</button></div><p class="dialog-error">${escapeHtml(error instanceof Error ? error.message : "请稍后重试")}</p>`;
    dialog.querySelector("[data-close]")?.addEventListener("click", () => { dialog.close(); dialog.remove(); });
  }
}

export async function mountVocabularies(root: HTMLElement) {
  try {
    const [user, vocabularies, selections] = await Promise.all([
      getAccount(), apiRequest<Vocabulary[]>("/vocabularies"), apiRequest<Selection[]>("/vocabularies/selections"),
    ]);
    const stats = await Promise.all(vocabularies.map(vocabulary => apiRequest<Stats>(`/vocabularies/${vocabulary.id}/stats`).catch(() => ({ wordCount: 0, learned: 0, due: 0, new: 0, masteryRate: 0 }))));
    const selected = new Map(selections.map(item => [item.vocabularyId, item.enabled]));
    const body = `<section class="panel"><div class="vocab-page-head"><div><strong>学习词库</strong><span>${vocabularies.filter(vocabulary => selected.get(vocabulary.id)).length} 个已启用 · ${vocabularies.length} 个可用</span></div>${transferActions()}</div><div class="vocab-page-list">${vocabularies.map((vocabulary, index) => {
      const row = stats[index];
      const enabled = selected.get(vocabulary.id) ?? false;
      return `<article class="vocab-page-item"><div class="vocab-page-main"><div class="vocab-item-title"><label><input type="checkbox" data-select="${vocabulary.id}" ${enabled ? "checked" : ""}><strong>${escapeHtml(vocabulary.name)}</strong></label><span>${vocabulary.kind === "system" ? "系统" : "自建"}</span></div><p>${escapeHtml(vocabulary.description || "词汇学习集合")}</p><div class="vocab-progress"><span style="width:${Math.min(100, row.masteryRate)}%"></span></div><small>${row.wordCount} 词 · 已学 ${row.learned} · 到期 ${row.due} · 未学 ${row.new}</small></div><div class="vocab-page-side"><strong>${row.masteryRate}%</strong><button type="button" data-vocab-detail="${vocabulary.id}">查看</button></div></article>`;
    }).join("") || emptyState("还没有词库", "导入一份 JSON、Excel 或 CSV 词表开始学习。", transferActions())}</div></section>
    <section class="panel data-transfer-panel"><div class="panel-title"><div><span class="section-kicker">兼容数据</span><strong>账号备份与迁移</strong><p>完整备份包含词汇、FSRS 卡片、复习记录和账号设置。</p></div></div><div class="data-action-grid"><button type="button" data-export-backup><strong>导出账号备份</strong><span>可重新导入的 V2 JSON</span></button><button type="button" data-export-reviews><strong>导出复习日志</strong><span>用于检查与分析复习记录</span></button></div></section>`;
    root.innerHTML = pageShell({ active: "/vocabularies", title: "我的词库", subtitle: "选择学习范围，或导入自己的词汇与旧版进度。", user, body, className: "vocabularies-page" });
    root.querySelectorAll<HTMLInputElement>("[data-select]").forEach(input => input.addEventListener("change", async () => {
      input.disabled = true;
      try { await apiRequest(`/vocabularies/${input.dataset.select}/selection`, { method: "PUT", body: JSON.stringify({ enabled: input.checked }) }); showToast(input.checked ? "词库已启用" : "词库已停用", "success"); }
      catch { input.checked = !input.checked; showToast("词库选择保存失败", "error"); }
      finally { input.disabled = false; }
    }));
    root.querySelectorAll<HTMLButtonElement>("[data-vocab-detail]").forEach(button => button.addEventListener("click", () => {
      const vocabulary = vocabularies.find(item => item.id === button.dataset.vocabDetail);
      if (vocabulary) void openVocabulary(vocabulary);
    }));
    bindDataTransfer(root, () => mountVocabularies(root));
  } catch (error) {
    root.innerHTML = pageShell({ active: "/vocabularies", title: "我的词库", subtitle: "选择今天要学习的词库。", body: emptyState("暂时无法读取词库", error instanceof Error ? error.message : "请确认网络连接后重试。") });
  }
}
