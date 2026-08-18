import { describe, expect, it } from "vitest";
import { APP_BASE, appHref, currentRoute, restoreSpaRoute } from "./router";

describe("router", () => {
  it("builds links relative to the configured application base", () => {
    expect(appHref("/history")).toBe(`${APP_BASE}/history` || "/history");
    expect(appHref("/")).toBe(`${APP_BASE}/` || "/");
  });

  it("removes the application base from a browser pathname", () => {
    expect(currentRoute(`${APP_BASE}/study/review`)).toBe("/study/review");
  });

  it("restores a route saved by the Pages fallback", () => {
    sessionStorage.setItem("kaoyan-spa-route", "/settings?tab=data");
    restoreSpaRoute();
    expect(window.location.pathname).toBe(appHref("/settings"));
    expect(window.location.search).toBe("?tab=data");
    expect(sessionStorage.getItem("kaoyan-spa-route")).toBeNull();
  });
});
