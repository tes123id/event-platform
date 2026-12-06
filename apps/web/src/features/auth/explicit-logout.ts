const EXPLICIT_LOGOUT_KEY = 'eventplatform:explicit-logout';

function storage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function markExplicitLogout(): void {
  storage()?.setItem(EXPLICIT_LOGOUT_KEY, '1');
}

export function hasExplicitLogout(): boolean {
  return storage()?.getItem(EXPLICIT_LOGOUT_KEY) === '1';
}

export function clearExplicitLogout(): void {
  storage()?.removeItem(EXPLICIT_LOGOUT_KEY);
}
