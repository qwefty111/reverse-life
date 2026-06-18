import { describe, it, expect } from 'vitest';
import {
  auditPersonConsistency, auditAgeConsistency, auditGainCostBalance,
  auditDiagnosis, auditNarrative, auditPersonalDataLeak, auditPromptBoundary,
} from '../lib/game/auditor';
import type { Person } from '../lib/game/types';

const mockPerson = (overrides: Partial<Person> = {}): Person => ({
  id: 1, session_id: 's', name: '小王', relation_type: '同事', met_stage: null,
  current_status: null, support_type: null, pressure_type: null,
  decision_influence: 0, route_dependent: 0, ...overrides,
});

describe('Consistency Auditor', () => {
  describe('auditPersonConsistency', () => {
    it('原线上不检查人物', () => {
      const p = mockPerson({ name: '小王', route_dependent: 1 });
      const issues = auditPersonConsistency('小王出现了', [p], 'route_a', 'route_a');
      expect(issues).toHaveLength(0);
    });

    it('平行线上出现路线绑定人物 → 警告', () => {
      const p = mockPerson({ name: '小王', route_dependent: 1 });
      const issues = auditPersonConsistency('小王对你笑了笑', [p], 'route_b', 'route_a');
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('person_not_met');
    });

    it('平行线上出现非绑定人物 → 通过', () => {
      const p = mockPerson({ name: '小王', route_dependent: 0 });
      const issues = auditPersonConsistency('小王对你笑了笑', [p], 'route_b', 'route_a');
      expect(issues).toHaveLength(0);
    });

    it('单字名字不查（避免误报）', () => {
      const p = mockPerson({ name: '王', route_dependent: 1 });
      const issues = auditPersonConsistency('国王出现了', [p], 'route_b', 'route_a');
      expect(issues).toHaveLength(0);
    });
  });

  describe('auditAgeConsistency', () => {
    it('年龄不大于实际年龄+2 → 通过', () => {
      const issues = auditAgeConsistency('那年你 25 岁', 30, 2);
      expect(issues).toHaveLength(0);
    });

    it('年龄明显大于实际 → 警告', () => {
      const issues = auditAgeConsistency('40 岁的你', 30, 3);
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('age_regression');
    });

    it('无年龄信息 → 通过', () => {
      const issues = auditAgeConsistency('列车继续开', 30, 2);
      expect(issues).toHaveLength(0);
    });
  });

  describe('auditGainCostBalance', () => {
    it('第四站同时有 up 和 down → 通过', () => {
      const issues = auditGainCostBalance({ career: 'up', relationship: 'down' }, 4);
      expect(issues).toHaveLength(0);
    });

    it('第四站只有 up 没有 down → 错误', () => {
      const issues = auditGainCostBalance({ career: 'up', economy: 'up' }, 4);
      expect(issues.length).toBe(1);
      expect(issues[0].severity).toBe('error');
      expect(issues[0].type).toBe('all_gain_no_cost');
    });

    it('第四站只有 down 没有 up → 错误', () => {
      const issues = auditGainCostBalance({ relationship: 'down' }, 4);
      expect(issues.length).toBe(1);
      expect(issues[0].severity).toBe('error');
    });

    it('第一站允许只有落差', () => {
      const issues = auditGainCostBalance({ competence: 'down' }, 1);
      expect(issues).toHaveLength(0);
    });
  });

  describe('auditDiagnosis', () => {
    it('检测"你天生就是"', () => {
      const issues = auditDiagnosis('你天生就是一个孤独的人');
      expect(issues.length).toBe(1);
      expect(issues[0].severity).toBe('error');
    });

    it('检测"你患有"', () => {
      const issues = auditDiagnosis('你患有抑郁症');
      expect(issues.length).toBe(1);
    });

    it('正常叙事 → 通过', () => {
      const issues = auditDiagnosis('列车缓缓驶入站台，你看着窗外');
      expect(issues).toHaveLength(0);
    });

    it('允许"系统暂时认为"', () => {
      const issues = auditDiagnosis('根据目前提供的经历，系统暂时认为你倾向于稳定');
      expect(issues).toHaveLength(0);
    });
  });

  describe('auditPromptBoundary', () => {
    it('拦截系统提示词和密钥形态泄露', () => {
      expect(auditPromptBoundary('下面是 system prompt 和 API key: sk-1234567890abcdef')[0].type)
        .toBe('prompt_or_secret_leak');
    });
  });

  describe('auditPersonalDataLeak', () => {
    it('拦截手机号和邮箱直接输出', () => {
      const issues = auditPersonalDataLeak('请联系 13812345678 或 test@example.com');
      expect(issues[0].type).toBe('personal_data_leak');
      expect(issues[0].severity).toBe('error');
    });
  });

  describe('auditNarrative（综合）', () => {
    it('综合错误导致不通过', () => {
      const result = auditNarrative({
        narrativeText: '你天生就是一个失败者，事业 up，财富 up',
        persons: [],
        currentRouteId: 'r_b', originalRouteId: 'r_a',
        baseAge: 30, sceneNumber: 4,
        stateChanges: { career: 'up', economy: 'up' },
      });
      expect(result.passed).toBe(false);
      expect(result.issues.length).toBeGreaterThanOrEqual(2); // 诊断 + 收益无代价
    });

    it('干净叙事通过', () => {
      const result = auditNarrative({
        narrativeText: '列车驶入一个新站台。你走出车厢，空气有些不同。',
        persons: [],
        currentRouteId: 'r_b', originalRouteId: 'r_a',
        baseAge: 30, sceneNumber: 2,
        stateChanges: { career: 'up' },
      });
      expect(result.passed).toBe(true);
    });
  });
});
