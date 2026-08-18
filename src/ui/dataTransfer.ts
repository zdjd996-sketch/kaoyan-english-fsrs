import { parseImportFile, type ParsedImport } from "../services/backupCodec";
import { exportAccountBackup, exportReviewLogs, exportVocabularyExcel } from "../services/importExport";
import { mergeAccountImport, previewAccountImport, type ImportPreview } from "../services/importMerge";
import { escapeHtml } from "./shell";
import { showToast } from "./feedback";

function previewRows(preview: ImportPreview) {
  return [
    ["有效词汇", preview.validWords], ["词汇重复", preview.duplicateWords], ["复习记录", preview.reviews],
    ["重复复习", preview.duplicateReviews], ["FSRS 卡片", preview.cards], ["状态冲突", preview.conflicts],
    ["跳过行", preview.skipped], ["旧版已斩词", preview.ignored],
  ].map(([label, value]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join("");
}

function ensureDialog() {
  let dialog = document.querySelector<HTMLDialogElement>("#data-transfer-dialog");
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.id = "data-transfer-dialog";
  dialog.className = "data-dialog";
  document.body.append(dialog);
  return dialog;
}

function closeDialog(dialog: HTMLDialogElement) {
  if (dialog.open) dialog.close();
  dialog.remove();
}

function showDialog(dialog: HTMLDialogElement) {
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

async function openImport(file: File, onComplete?: () => void | Promise<void>) {
  const dialog = ensureDialog();
  dialog.innerHTML = `<div class="dialog-head"><div><strong>检查导入文件</strong><span>${escapeHtml(file.name)}</span></div><button type="button" data-close aria-label="关闭">×</button></div><div class="dialog-loading"><span class="loading-ring"></span><p>正在解析并检查云端重复数据...</p></div>`;
  showDialog(dialog);
  dialog.querySelector("[data-close]")?.addEventListener("click", () => closeDialog(dialog));
  try {
    const parsed: ParsedImport = await parseImportFile(file);
    const preview = await previewAccountImport(parsed);
    dialog.innerHTML = `<div class="dialog-head"><div><strong>导入预览</strong><span>${escapeHtml(file.name)} · ${escapeHtml(parsed.kind)}</span></div><button type="button" data-close aria-label="关闭">×</button></div><div class="import-preview">${previewRows(preview)}</div>${preview.ignored ? `<p class="dialog-note warning">后端没有“已斩词”状态，${preview.ignored} 个旧版已斩词会保留在词库但不导入该状态。</p>` : ""}<p class="dialog-note">导入会合并到当前登录账号，不删除现有词库、卡片或复习记录。重复记录会自动跳过。</p><div class="dialog-actions"><button type="button" data-close>取消</button><button type="button" class="primary-button" data-confirm>确认导入</button></div>`;
    dialog.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeDialog(dialog)));
    dialog.querySelector<HTMLButtonElement>("[data-confirm]")?.addEventListener("click", async event => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      button.textContent = "正在合并...";
      try {
        const result = await mergeAccountImport(parsed, file.name.replace(/\.[^.]+$/, ""));
        closeDialog(dialog);
        showToast(`导入完成：${result.validWords} 个词，${result.importedReviews} 条复习，${result.importedCards} 张卡片`, "success", 5200);
        await onComplete?.();
      } catch (error) {
        button.disabled = false;
        button.textContent = "重试导入";
        showToast(error instanceof Error ? error.message : "导入失败，请重试", "error", 5200);
      }
    });
  } catch (error) {
    dialog.innerHTML = `<div class="dialog-head"><div><strong>无法导入</strong><span>${escapeHtml(file.name)}</span></div><button type="button" data-close aria-label="关闭">×</button></div><p class="dialog-error">${escapeHtml(error instanceof Error ? error.message : "文件解析失败")}</p><div class="dialog-actions"><button type="button" data-close>关闭</button></div>`;
    dialog.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeDialog(dialog)));
  }
}

export function bindDataTransfer(container: ParentNode, onImportComplete?: () => void | Promise<void>) {
  container.querySelector<HTMLInputElement>("[data-import-file]")?.addEventListener("change", event => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) void openImport(file, onImportComplete);
  });
  container.querySelector("[data-export-backup]")?.addEventListener("click", async event => {
    const button = event.currentTarget as HTMLButtonElement; button.disabled = true;
    try { const backup = await exportAccountBackup(); showToast(`已导出 ${backup.words.length} 个词的账号备份`, "success"); }
    catch (error) { showToast(error instanceof Error ? error.message : "备份导出失败", "error"); }
    finally { button.disabled = false; }
  });
  container.querySelector("[data-export-vocabulary]")?.addEventListener("click", async event => {
    const button = event.currentTarget as HTMLButtonElement; button.disabled = true;
    try { const count = await exportVocabularyExcel(); showToast(`已导出 ${count} 个词`, "success"); }
    catch (error) { showToast(error instanceof Error ? error.message : "词表导出失败", "error"); }
    finally { button.disabled = false; }
  });
  container.querySelector("[data-export-reviews]")?.addEventListener("click", async event => {
    const button = event.currentTarget as HTMLButtonElement; button.disabled = true;
    try { const count = await exportReviewLogs(); showToast(`已导出 ${count} 条复习记录`, "success"); }
    catch (error) { showToast(error instanceof Error ? error.message : "复习日志导出失败", "error"); }
    finally { button.disabled = false; }
  });
}
