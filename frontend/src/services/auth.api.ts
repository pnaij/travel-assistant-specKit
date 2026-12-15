import type { Role, User, UserAccount } from "../types";

const BASE = "/api";
const TOKEN_KEY = "travel-assistant-token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearToken(): void {
  setToken(null);
}

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? `请求失败（HTTP ${res.status}）`;
  } catch {
    return `请求失败（HTTP ${res.status}）`;
  }
}

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { authorization: `Bearer ${token}` } : {};
}

/**
 * 统一 fetch 包装：注入 Bearer 令牌；遇 401 清除令牌并广播登出事件，
 * 由 AuthProvider 监听后回到登录页。
 */
export async function authFetch(input: string, init?: RequestInit): Promise<Response> {
  const token = getToken();
  const headers = new Headers(init?.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent("travel:logout"));
  }
  return res;
}

async function postJson(path: string, body: unknown): Promise<Response> {
  return authFetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function login(
  username: string,
  password: string,
): Promise<{ token: string; user: User }> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { token: string; user: User };
  setToken(data.token);
  return data;
}

export async function logout(): Promise<void> {
  try {
    if (getToken()) {
      await fetch(`${BASE}/auth/logout`, { method: "POST", headers: authHeaders() });
    }
  } catch {
    // 登出失败不阻塞本地清除。
  } finally {
    clearToken();
  }
}

export async function fetchMe(): Promise<User> {
  const res = await authFetch(`${BASE}/me`);
  if (!res.ok) throw new Error(await errorText(res));
  return (await res.json()) as User;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await postJson("/auth/change-password", { currentPassword, newPassword });
  if (!res.ok) throw new Error(await errorText(res));
}

export async function listUsers(): Promise<UserAccount[]> {
  const res = await authFetch(`${BASE}/users`);
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { users: UserAccount[] };
  return data.users;
}

export async function createUser(
  username: string,
  password: string,
  role?: Role,
): Promise<UserAccount> {
  const res = await postJson("/users", { username, password, role });
  if (!res.ok) throw new Error(await errorText(res));
  return (await res.json()) as UserAccount;
}

export async function setUserRole(id: string, role: Role): Promise<UserAccount> {
  const res = await authFetch(`${BASE}/users/${id}/role`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error(await errorText(res));
  return (await res.json()) as UserAccount;
}

export async function resetUserPassword(id: string, newPassword: string): Promise<void> {
  const res = await postJson(`/users/${id}/reset-password`, { newPassword });
  if (!res.ok) throw new Error(await errorText(res));
}
