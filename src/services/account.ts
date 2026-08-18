import { apiRequest } from "./api";

export type AccountUser = { id: string; email: string; nickname: string };

export async function getAccount() {
  const result = await apiRequest<{ user: AccountUser | null }>("/auth/me");
  if (!result.user) throw new Error("unauthorized");
  return result.user;
}
