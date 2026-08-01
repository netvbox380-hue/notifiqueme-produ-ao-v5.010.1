/**
 * Acesso defensivo ao Web Storage.
 * Safari/iOS pode lançar SecurityError/QuotaExceededError mesmo quando
 * localStorage/sessionStorage existem, especialmente em modo privado,
 * WebViews ou após restauração de sessão.
 */
export function safeStorageGet(
  storage: "local" | "session",
  key: string,
): string | null {
  if (typeof window === "undefined") return null;
  try {
    const target = storage === "local" ? window.localStorage : window.sessionStorage;
    return target.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(
  storage: "local" | "session",
  key: string,
  value: string,
): boolean {
  if (typeof window === "undefined") return false;
  try {
    const target = storage === "local" ? window.localStorage : window.sessionStorage;
    target.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeStorageRemove(
  storage: "local" | "session",
  key: string,
): boolean {
  if (typeof window === "undefined") return false;
  try {
    const target = storage === "local" ? window.localStorage : window.sessionStorage;
    target.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
