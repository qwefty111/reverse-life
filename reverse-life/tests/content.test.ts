import { describe, it, expect } from 'vitest';
import {
  CORE_CONTENT_NODES,
  TRANSFER_INVESTIGATION_STEPS,
  contentReadinessReport,
  fallbackParallelScene,
  normalizeChapterSupplement,
  normalizeTransferInvestigationAnswer,
  parseChapterEditInstruction,
  parseChapterReorderInstruction,
  parseChapterSealInstruction,
} from '../lib/game/content';

describe('commercial content system', () => {
  it('provides at least 30 editorially designed core nodes', () => {
    expect(CORE_CONTENT_NODES.length).toBeGreaterThanOrEqual(30);
  });

  it('each critical node defines intent, emotion, feedback, skip and fallback strategy', () => {
    const criticalNodes = CORE_CONTENT_NODES.filter(node => node.critical);
    expect(criticalNodes.length).toBeGreaterThan(20);

    for (const node of criticalNodes) {
      expect(node.purpose.length).toBeGreaterThan(6);
      expect(node.collects.length).toBeGreaterThan(0);
      expect(node.playerEmotion.length).toBeGreaterThan(1);
      expect(node.visibleFeedback.length).toBeGreaterThan(1);
      expect(node.nextSuspense.length).toBeGreaterThan(1);
      expect(node.skipStrategy.length).toBeGreaterThan(1);
      expect(node.fallbackStrategy.length).toBeGreaterThan(1);
      expect(node.action.scene_text.length).toBeGreaterThan(20);
    }
  });

  it('covers the complete eight-act experience curve in editorial order', () => {
    const expectedActs = [
      'awakening',
      'current_carriage',
      'past_route',
      'chapter_review',
      'transfer_investigation',
      'transfer_confirmation',
      'parallel_life',
      'comparison_action',
    ];
    const nodesByAct = new Map<string, typeof CORE_CONTENT_NODES>();
    for (const node of CORE_CONTENT_NODES) {
      nodesByAct.set(node.act, [...(nodesByAct.get(node.act) ?? []), node]);
    }

    for (const act of expectedActs) {
      expect(nodesByAct.get(act)?.length ?? 0, `${act} must have content nodes`).toBeGreaterThan(0);
    }

    const firstActOrder = CORE_CONTENT_NODES
      .slice()
      .sort((a, b) => a.order - b.order)
      .reduce<string[]>((acts, node) => {
        if (!acts.includes(node.act)) acts.push(node.act);
        return acts;
      }, []);
    expect(firstActOrder).toEqual(expectedActs);
    expect(nodesByAct.get('transfer_investigation')?.length).toBe(5);
    expect(nodesByAct.get('parallel_life')?.length).toBe(5);
  });

  it('does not leave internal placeholder language in critical node metadata', () => {
    const bannedFragments = ['固定五站 fallback', 'TODO', '占位', '一句 prompt', '泛泛 fallback'];
    for (const node of CORE_CONTENT_NODES.filter(node => node.critical)) {
      const metadataText = [
        node.purpose,
        node.playerEmotion,
        node.visibleFeedback,
        node.nextSuspense,
        node.skipStrategy,
        node.fallbackStrategy,
      ].join('\n');
      for (const fragment of bannedFragments) {
        expect(metadataText, `${node.id} should not contain ${fragment}`).not.toContain(fragment);
      }
    }
  });

  it('keeps transfer investigation as a five-act strong flow', () => {
    expect(TRANSFER_INVESTIGATION_STEPS.map(step => step.id)).toEqual([
      'real_options',
      'decision_influence',
      'available_baggage',
      'change_intent',
      'acceptable_loss',
    ]);
    for (const step of TRANSFER_INVESTIGATION_STEPS) {
      expect(step.intro.length).toBeGreaterThan(20);
      expect(step.hint.length).toBeGreaterThan(20);
    }
  });

  it('turns skipped transfer answers into explicit unknown fields', () => {
    const step = TRANSFER_INVESTIGATION_STEPS[0];
    const normalized = normalizeTransferInvestigationAnswer(step, '暂时不回答');

    expect(normalized.skipped).toBe(true);
    expect(normalized.displayText).toContain('暂时不确认');
    expect(normalized.storedText).toContain('未知/待确认');
    expect(normalized.storedText).toContain('不得补写成 confirmed_fact');
  });

  it('keeps concrete transfer answers tied to the current investigation step', () => {
    const step = TRANSFER_INVESTIGATION_STEPS[1];
    const normalized = normalizeTransferInvestigationAnswer(step, '妈妈反对，伴侣支持');

    expect(normalized.skipped).toBe(false);
    expect(normalized.displayText).toBe('妈妈反对，伴侣支持');
    expect(normalized.storedText).toBe(`${step.title}：妈妈反对，伴侣支持`);
  });

  it('normalizes chapter supplement without forcing users to invent missing memories', () => {
    const skipped = normalizeChapterSupplement('暂时不补充');
    expect(skipped.skipped).toBe(true);
    expect(skipped.displayText).toBe('先按这版章节继续');
    expect(skipped.storedText).toBe('');

    const concrete = normalizeChapterSupplement('还有一段在培训机构的三年');
    expect(concrete.skipped).toBe(false);
    expect(concrete.storedText).toContain('章节补充');
    expect(concrete.storedText).toContain('培训机构');
  });

  it('parses chapter title edit instructions for text-first calibration', () => {
    expect(parseChapterEditInstruction('第2章改成在工厂和下班自学之间摇摆', 6)).toEqual({
      ok: true,
      chapterIndex: 2,
      title: '在工厂和下班自学之间摇摆',
    });
    expect(parseChapterEditInstruction('3：来到杭州重新开始', 6)).toEqual({
      ok: true,
      chapterIndex: 3,
      title: '来到杭州重新开始',
    });
    expect(parseChapterEditInstruction('第9章改成另一个标题', 6).ok).toBe(false);
    expect(parseChapterEditInstruction('第1章改成家', 6).ok).toBe(false);
  });

  it('parses chapter reorder instructions for text-first calibration', () => {
    expect(parseChapterReorderInstruction('第2章移到第4章前面', 6)).toEqual({
      ok: true,
      fromIndex: 2,
      targetIndex: 4,
      placement: 'before',
    });
    expect(parseChapterReorderInstruction('把5移到3后面', 6)).toEqual({
      ok: true,
      fromIndex: 5,
      targetIndex: 3,
      placement: 'after',
    });
    expect(parseChapterReorderInstruction('第2章移到第2章前面', 6).ok).toBe(false);
    expect(parseChapterReorderInstruction('第9章移到第1章前面', 6).ok).toBe(false);
  });

  it('parses chapter seal instructions without deleting by ambiguity', () => {
    expect(parseChapterSealInstruction('封存第3章', 6)).toEqual({
      ok: true,
      chapterIndex: 3,
    });
    expect(parseChapterSealInstruction('第4章不要了', 6)).toEqual({
      ok: true,
      chapterIndex: 4,
    });
    expect(parseChapterSealInstruction('封存第7章', 6).ok).toBe(false);
    expect(parseChapterSealInstruction('封存第1章', 1).ok).toBe(false);
  });

  it('does not ship generic parallel-life fallback choices', () => {
    const banned = ['继续往前', '停下来想想', '回头看看来时的路'];
    for (let order = 1; order <= 5; order++) {
      const scene = fallbackParallelScene(order);
      const labels = scene.choices?.map(choice => choice.label) ?? [];
      expect(labels.some(label => banned.some(phrase => label.includes(phrase)))).toBe(false);
    }
  });

  it('enforces butterfly effect and gain-cost balance in fallback scenes', () => {
    expect(fallbackParallelScene(3).butterfly_effect).toContain('不再认识');

    const fourth = fallbackParallelScene(4).state_changes;
    expect(Object.values(fourth)).toContain('up');
    expect(Object.values(fourth)).toContain('down');
  });

  it('passes machine-readable commercial content readiness checks', () => {
    const report = contentReadinessReport();
    expect(report.approved_for_commercial_content_review).toBe(true);
    expect(report.issues).toEqual([]);
  });
});
