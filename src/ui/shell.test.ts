import { describe, expect, it } from "vitest";
import { emptyState, escapeHtml, pageShell } from "./shell";

describe("shared page shell", () => {
  it("escapes user-facing values and marks the active route", () => {
    const html = pageShell({ active: "/history", title: "学习 <历史>", subtitle: "记录", user: { nickname: "A&B" }, body: "<section>body</section>" });
    expect(html).toContain("学习 &lt;历史&gt;");
    expect(html).toContain('href="/history" class="active"');
    expect(html).toContain("A&amp;B");
  });

  it("renders reusable empty states", () => {
    expect(emptyState("没有数据", "请稍后重试")).toContain("没有数据");
    expect(escapeHtml('a"b')).toBe("a&quot;b");
  });
});
