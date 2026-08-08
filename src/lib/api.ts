const TOKEN_KEY = "ruralclap_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function removeToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(
  path: string,
  options?: { method?: string; body?: unknown; skipAuth?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (!options?.skipAuth && token) headers.Authorization = `Bearer ${token}`;
  if (options?.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`/api${path}`, {
    method: options?.method || "GET",
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && token && !path.startsWith("/auth")) {
    removeToken();
    window.dispatchEvent(new Event("ruralclap:unauthorized"));
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Request failed (${res.status})`
    );
  }
  return data as T;
}
