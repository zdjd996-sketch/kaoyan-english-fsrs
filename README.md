# 考研英语核心词 FSRS

前端使用 Vite + TypeScript，后端使用 Flask。登录账号后的词库、FSRS 卡片、复习记录和设置通过独立部署的后端同步。

## 本地运行

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

默认前端请求 `http://127.0.0.1:5000/api`。后端需允许前端来源携带 Cookie，并在跨站部署时使用 HTTPS、`SameSite=None` 和 `Secure` 会话 Cookie。

## GitHub Pages

仓库工作流会执行类型检查、单元测试和生产构建，再发布 `dist`。在仓库的 Actions variables 中设置：

- `VITE_API_BASE_URL`：独立部署的 Flask API 地址，必须以 `/api` 结尾。

默认 Pages 子路径为 `/kaoyan-english-fsrs/`。仓库改名时同时修改 `VITE_BASE_PATH`，或在构建环境中覆盖它。
