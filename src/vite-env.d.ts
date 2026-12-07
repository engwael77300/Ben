/// <reference types="vite/client" />

declare module 'sql.js/dist/sql-asm.js' {
  import type { InitSqlJsStatic } from 'sql.js';
  const initSqlJs: InitSqlJsStatic;
  export default initSqlJs;
}

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

interface Window {
  initSqlJs?: (config?: Record<string, unknown>) => Promise<import('sql.js').SqlJsStatic>;
}

interface WindowEventMap {
  beforeinstallprompt: BeforeInstallPromptEvent;
}
