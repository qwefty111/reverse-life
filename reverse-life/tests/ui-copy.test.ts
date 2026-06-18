import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('game UI copy quality', () => {
  it('does not expose backend-style loading, failure copy or mojibake in the main game page', () => {
    const gamePage = readFileSync(join(process.cwd(), 'app/game/page.tsx'), 'utf8');
    const roughPhrases = [
      '生成失败',
      '识别失败',
      '网络错误',
      '加载失败',
      '加载中...',
      '连接中断',
      '初始化失败',
      '章节确认失败',
      '章节改签失败',
      '章节调序失败',
      '章节封存失败',
      '请稍后再试',
      '说点什么...',
      '尚未解锁记忆卡',
      '尚未记录人物',
    ];
    const mojibakeMarkers = [
      '鍥',
      '鈥',
      '鐢',
      '璇',
      '绔犺',
      '杞︾エ',
      '姝ｅ湪',
      String.fromCodePoint(0xfffd),
    ];

    for (const phrase of [...roughPhrases, ...mojibakeMarkers]) {
      expect(gamePage).not.toContain(phrase);
    }

    expect(gamePage).toContain('正在翻开车票');
    expect(gamePage).toContain('车厢广播短暂失真');
    expect(gamePage).toContain('车厢信号短暂中断');
    expect(gamePage).toContain('把这一段写给列车员');
    expect(gamePage).toContain('这节车厢还没有亮起记忆卡');
    expect(gamePage).toContain('列车员正在核对上一站的车票。');
  });
});
