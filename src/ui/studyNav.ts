import { renderNav } from "./nav";

export function studyNav(active: "/" | "/vocabularies" | "/history" | "/settings", userLabel = "") {
  return renderNav(active, userLabel);
}
