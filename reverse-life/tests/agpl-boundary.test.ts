import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

const FIRST_PARTY_ROOTS = ['app', 'lib', 'tests'];
const TEXT_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.mjs', '.cjs', '.js', '.jsx']);
const SKIP_DIRS = ['node_modules', '.next', '.runtime', 'vendor', 'research'];

/**
 * 《回程》直接复制并改造了 SillyTavern 的 AGPL-3.0 源码（见 vendor/sillytavern 与
 * THIRD_PARTY_NOTICES.md）。SillyTavern 的设计思路（WorldInfo / PromptManager /
 * Extension Prompt / token budget / OpenAI-compatible 路由）已经在 lib/game 下以
 * 独立实现的方式融合进产品。
 *
 * 这条守门规则的存在原因不是风格，是法律与架构：
 * 一旦有业务代码直接 import 了 vendor 下的 AGPL 源码，整个《回程》代码库都会被
 * AGPL 的传染性条款锁定，后续商业化发行与闭源使用都会受到限制。所以这里用工程
 * 手段强制：业务代码永远不得引用 vendor/ 或 research/ 下的任何模块。
 *
 * 允许的反向依赖：vendor/research 不会被任何运行时代码引用，只作为研究与对照存在。
 */

function isSkipped(path: string) {
  return SKIP_DIRS.some(part => path.includes(join(part)) || path.includes(`\\${part}\\`) || path.includes(`/${part}/`));
}

function hasTextExtension(path: string) {
  return Array.from(TEXT_EXTENSIONS).some(ext => path.endsWith(ext));
}

function collectFiles(path: string, files: string[] = []) {
  if (!existsSync(path) || isSkipped(path)) return files;
  const stat = statSync(path);
  if (stat.isFile()) {
    if (hasTextExtension(path)) files.push(path);
    return files;
  }
  if (!stat.isDirectory()) return files;
  for (const entry of readdirSync(path)) collectFiles(join(path, entry), files);
  return files;
}

const IMPORT_PATTERNS: RegExp[] = [
  // ES module: from "..." / from '...'
  /\bfrom\s+['"][^'"]*(?:vendor|research)[^'"]*sillytavern[^'"]*['"]/i,
  /\bfrom\s+['"][^'"]*(?:^|[\/\\])vendor[\/\\]/i,
  /\bfrom\s+['"][^'"]*(?:^|[\/\\])research[\/\\]/i,
  // CommonJS: require("...")
  /\brequire\s*\(\s*['"][^'"]*(?:^|[\/\\])vendor[\/\\]/i,
  /\brequire\s*\(\s*['"][^'"]*(?:^|[\/\\])research[\/\\]/i,
  // Dynamic import: import("...")
  /\bimport\s*\(\s*['"][^'"]*(?:^|[\/\\])vendor[\/\\]/i,
  /\bimport\s*\(\s*['"][^'"]*(?:^|[\/\\])research[\/\\]/i,
  // Path alias variants: @/vendor, ~/vendor, ../vendor, ../../research
  /\b(?:from|require\s*\(\s*|import\s*\(\s*)['"][^'"]*(?:@|~|\.\.?\/)+(?:\/)?(?:vendor|research)\//i,
];

describe('AGPL boundary integrity', () => {
  it('first-party code never imports from vendor/ or research/ AGPL sources', () => {
    const files = FIRST_PARTY_ROOTS.flatMap(target => collectFiles(join(ROOT, target)));
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      const rel = relative(ROOT, file);
      for (const pattern of IMPORT_PATTERNS) {
        const match = text.match(pattern);
        if (match) violations.push(`${rel}: ${match[0].trim()}`);
      }
    }

    expect(violations, violations.join('\n')).toEqual([]);
  });

  it('documents the SillyTavern AGPL boundary in THIRD_PARTY_NOTICES.md', () => {
    const noticesPath = join(ROOT, 'THIRD_PARTY_NOTICES.md');
    expect(existsSync(noticesPath)).toBe(true);
    const text = readFileSync(noticesPath, 'utf8');
    // 关键词必须同时出现：来源、许可证、边界声明
    expect(text).toMatch(/SillyTavern/i);
    expect(text).toMatch(/AGPL|GNU Affero General Public License/i);
  });
});
