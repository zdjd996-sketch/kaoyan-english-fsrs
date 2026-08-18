import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const productionBase = env.VITE_BASE_PATH || "/kaoyan-english-fsrs/";
  return {
    base: command === "serve" ? "/" : productionBase,
    plugins: [],
    server: {
      watch: { ignored: ["**/.playwright-cli/**", "**/output/**", "**/.tmp/**"] },
    },
  };
});
