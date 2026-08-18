const normalizedBase = (() => {
  const value = String(import.meta.env.BASE_URL || "/");
  if (value === "/") return "";
  return `/${value.replace(/^\/+|\/+$/g, "")}`;
})();

export const APP_BASE = normalizedBase;

export function appHref(path = "/") {
  const normalized = path === "/" ? "/" : `/${path.replace(/^\/+/, "")}`;
  return `${APP_BASE}${normalized}` || "/";
}

export function currentRoute(pathname = window.location.pathname) {
  let route = pathname;
  if (APP_BASE && route.toLowerCase().startsWith(APP_BASE.toLowerCase())) {
    route = route.slice(APP_BASE.length) || "/";
  }
  route = `/${route.replace(/^\/+|\/+$/g, "")}`;
  return route === "//" || route === "" ? "/" : route;
}

export function restoreSpaRoute() {
  const saved = sessionStorage.getItem("kaoyan-spa-route");
  if (!saved) return;
  sessionStorage.removeItem("kaoyan-spa-route");
  const next = appHref(saved);
  window.history.replaceState(null, "", next);
}

export function navigate(path: string) {
  window.location.assign(appHref(path));
}
