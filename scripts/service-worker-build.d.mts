/** SWビルドの型。アプリの型チェックにNodeの型定義を持ち込まない。 */
import type { Plugin } from 'vite';
export function serviceWorker(): Plugin;
export function urlPathOf(name: string): string;
export function offlineManifest(directory: string): Promise<{ version: string; files: { path: string; sha256: string }[] }>;
export function writeServiceWorker(root: string, directory: string): Promise<{ version: string; files: { path: string; sha256: string }[] }>;
