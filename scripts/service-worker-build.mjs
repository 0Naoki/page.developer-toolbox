/** 配信する静的ファイルを列挙・照合し、依存を持たない固定名のSWを書き出す。 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { build } from 'vite';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * 配信フォルダからの相対パスを、ブラウザが要求の URL の pathname に書く表記にそろえる（SW は pathname と一覧を照合する）。
 * encodeURIComponent だと `[`・`]`・`+`・`@`・`,` なども符号化され、それらを含むファイルの要求が一覧に一致しない。
 * URL の解析に任せたうえで、ファイル名のままでは区切りと読まれる `%`・`?`・`#`・`\` と、解析で取り除かれる空白・制御文字
 * （末尾の空白、名前の中のタブ・改行など）だけを先に符号化する。
 * `a:b.txt` の `a:` をスキームと読まないよう、`./` を付けて相対パスとして解決する（SW 側の logic.ts の fileUrl と同じ）。
 *
 * @param name - `/` で区切った、配信フォルダからの相対パス。
 */
export const urlPathOf = (name) => new URL(`./${name.split('/').map((segment) => segment.replace(/[%?#\\\x00-\x20\x7f]/g, encodeURIComponent)).join('/')}`, 'https://example.invalid/').pathname.slice(1);

/** 配信フォルダ内の通常ファイルを再帰的に全件収集する。隠しファイルやテスト資材も対象で、SW自身だけは循環するため除く。 */
export async function offlineManifest(directory) {
  const files = [];
  /** 相対パスはフォルダ名を `/` でつないで作る。OS のパスを置き換えると、POSIX のファイル名の `\` まで区切りになるため */
  const visit = async (folder, segments) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isSymbolicLink()) throw new Error('配信フォルダにシンボリックリンクは置けません');
      if (entry.isDirectory()) await visit(path, [...segments, entry.name]);
      else if (entry.isFile()) {
        const name = [...segments, entry.name].join('/');
        if (name === 'sw.js') continue;
        files.push({ path: urlPathOf(name), sha256: sha256(await readFile(path)) });
      }
    }
  };
  await visit(directory, []);
  files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return { version: sha256(JSON.stringify(files)).slice(0, 16), files };
}

/** SWは自前の2ファイル以外をバンドルしない。仮想モジュールと第三者コードも拒否する。 */
export async function writeServiceWorker(root, directory) {
  const manifest = await offlineManifest(directory);
  const entry = resolve(root, 'src/serviceWorker/sw.ts');
  const allowed = new Set([entry, resolve(root, 'src/serviceWorker/logic.ts')]);
  const result = await build({
    configFile: false, logLevel: 'warn',
    define: { __OFFLINE_MANIFEST__: JSON.stringify(manifest) },
    build: {
      write: false, emptyOutDir: false, copyPublicDir: false, sourcemap: false, modulePreload: false,
      rolldownOptions: { input: entry, output: { format: 'iife', codeSplitting: false } },
    },
  });
  const chunks = (Array.isArray(result) ? result : [result]).flatMap((part) => part.output);
  const chunk = chunks[0];
  if (chunks.length !== 1 || chunk?.type !== 'chunk') throw new Error('SWを1ファイルにまとめられません');
  if (chunk.moduleIds.some((id) => id.startsWith('\0') || !allowed.has(resolve(id)))) throw new Error('SWに許可していない依存が入りました');
  await writeFile(join(directory, 'sw.js'), chunk.code, 'utf8');
  return manifest;
}

/** publicのコピーとライセンスの書き出しが終わった後に、最終成果物全体を一覧にする。 */
export function serviceWorker() {
  let root;
  let directory;
  return {
    name: 'offline-service-worker', apply: 'build', enforce: 'post',
    configResolved(config) { root = config.root; directory = resolve(root, config.build.outDir); },
    async closeBundle() { await writeServiceWorker(root, directory); },
  };
}
