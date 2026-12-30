export type AppTheme = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'savapp_theme';
const THEME_SYNC_EVENT = 'savapp:theme-sync';

let mediaListenerAttached = false;

export function isValidTheme(value: unknown): value is AppTheme {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function getSavedTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidTheme(raw)) return raw;
  } catch {
    // ignore storage access errors
  }
  return 'light';
}

export function resolveEffectiveTheme(theme: AppTheme): 'light' | 'dark' {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function updateDomThemeClass(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveEffectiveTheme(theme);
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.themeMode = theme;
  root.dataset.themeResolved = resolved;
  root.style.colorScheme = resolved;
}

function ensureSystemMediaListener(): void {
  if (mediaListenerAttached || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (getSavedTheme() === 'system') {
      updateDomThemeClass('system');
      window.dispatchEvent(new CustomEvent<AppTheme>(THEME_SYNC_EVENT, { detail: 'system' }));
    }
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
  } else if (typeof (mq as MediaQueryList & { addListener?: (cb: () => void) => void }).addListener === 'function') {
    (mq as MediaQueryList & { addListener: (cb: () => void) => void }).addListener(onChange);
  }
  mediaListenerAttached = true;
}

export function applyTheme(theme: AppTheme, persist = true): AppTheme {
  const safeTheme: AppTheme = isValidTheme(theme) ? theme : 'light';
  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, safeTheme);
    } catch {
      // ignore storage errors
    }
  }
  ensureSystemMediaListener();
  updateDomThemeClass(safeTheme);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppTheme>(THEME_SYNC_EVENT, { detail: safeTheme }));
  }
  return safeTheme;
}

export function emitThemeSync(theme: unknown): void {
  if (!isValidTheme(theme)) return;
  applyTheme(theme, true);
}

export function subscribeThemeChange(listener: (theme: AppTheme) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<AppTheme>;
    listener(isValidTheme(custom.detail) ? custom.detail : getSavedTheme());
  };
  const storageHandler = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY && isValidTheme(event.newValue)) {
      applyTheme(event.newValue, false);
    }
  };
  window.addEventListener(THEME_SYNC_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(THEME_SYNC_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}
