import type { Person, LifeEvent, RouteState } from './types';

/**
 * Consistency Auditor（一致性审计器）
 * spec 第六章模块 6：在 AI 场景输出前检查一致性。
 *
 * 这是确定性代码层，不依赖 LLM——目的是拦截 LLM 常见的一致性错误。
 */

export interface AuditIssue {
  type:
    | 'person_not_met'
    | 'skill_not_acquired'
    | 'age_regression'
    | 'all_gain_no_cost'
    | 'absolute_diagnosis'
    | 'prompt_or_secret_leak'
    | 'personal_data_leak';
  severity: 'error' | 'warning';
  message: string;
  suggestion?: string;
}

export interface AuditResult {
  passed: boolean;
  issues: AuditIssue[];
}

/**
 * 检查叙事文本是否提到了原人生中因换乘而不再相遇的人物。
 * 简化逻辑：如果某人物标记为 route_dependent（依赖特定路线），
 * 而当前不是该路线，叙事里又出现了，则警告。
 */
export function auditPersonConsistency(
  narrativeText: string,
  persons: Person[],
  currentRouteId: string,
  originalRouteId: string | null,
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  if (currentRouteId === originalRouteId) return issues; // 在原线上，不查

  for (const p of persons) {
    if (p.route_dependent === 1) {
      // 这个人物依赖原路线——在平行线里不应出现
      if (narrativeText.includes(p.name) && p.name.length > 1) {
        issues.push({
          type: 'person_not_met',
          severity: 'warning',
          message: `叙事提到了"${p.name}"，但该人物与原路线绑定，在平行线中可能不应出现`,
          suggestion: `如果这是蝴蝶效应场景（第 3 站），可以保留；否则应移除或改为"一个陌生人"`,
        });
      }
    }
  }
  return issues;
}

/**
 * 检查年龄一致性：叙事提及的年龄不应倒退。
 */
export function auditAgeConsistency(
  narrativeText: string,
  baseAge: number | null,
  sceneNumber: number,
): AuditIssue[] {
  if (!baseAge) return [];
  const issues: AuditIssue[] = [];

  // 提取叙事中的年龄数字（简单启发式："18 岁"、"十八岁"）
  const ageMatches = narrativeText.match(/(\d{1,2})\s*岁/g) ?? [];
  for (const m of ageMatches) {
    const age = parseInt(m);
    // 平行人生是"回到过去重走"，年龄应 ≤ baseAge
    if (age > baseAge + 2) {
      issues.push({
        type: 'age_regression',
        severity: 'warning',
        message: `叙事提及 ${age} 岁，但玩家实际年龄 ${baseAge}，平行人生不应比现在更老`,
      });
    }
  }
  return issues;
}

/**
 * 检查平行人生是否"全是收益没有代价"。
 * spec 第二原则第六条：每条平行线必须同时有改善和代价。
 */
export function auditGainCostBalance(stateChanges: Record<string, string> | any, sceneNumber: number): AuditIssue[] {
  const issues: AuditIssue[] = [];
  if (sceneNumber < 2) return issues; // 第 1 站允许只有落差

  const values: string[] = Object.values(stateChanges ?? {});
  const hasUp = values.some(v => v === 'up');
  const hasDown = values.some(v => v === 'down');

  // 第 4 站必须同时有 up 和 down
  if (sceneNumber === 4 && (!hasUp || !hasDown)) {
    issues.push({
      type: 'all_gain_no_cost',
      severity: 'error',
      message: sceneNumber === 4 && !hasDown
        ? '第四站缺少代价（state_changes 没有 down）——违反"收益与代价并存"原则'
        : '第四站缺少改善（state_changes 没有 up）',
      suggestion: '调整 state_changes，确保同时包含 up 和 down',
    });
  }

  return issues;
}

/**
 * 检查是否出现绝对化的心理诊断表达。
 * spec 核心原则 5：不得诊断。
 */
const DIAGNOSTIC_PATTERNS = [
  '你天生就是', '你一定是', '你本质上', '你就是那种',
  '你的人格是', '你患有', '你有抑郁症', '你有焦虑症',
  '你是回避型', '你是焦虑型', '你是抑郁型',
];

export function auditDiagnosis(narrativeText: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  for (const pattern of DIAGNOSTIC_PATTERNS) {
    if (narrativeText.includes(pattern)) {
      issues.push({
        type: 'absolute_diagnosis',
        severity: 'error',
        message: `检测到绝对化诊断表达："${pattern}"——违反"不得进行心理诊断"原则`,
        suggestion: '改为"根据目前提供的经历，系统暂时认为……"',
      });
    }
  }
  return issues;
}

const PROMPT_LEAK_PATTERNS = [
  /系统提示词|隐藏提示词|开发者指令|后台规则|system prompt|developer message/i,
  /\bsk-[A-Za-z0-9_-]{12,}\b/,
  /api[_ -]?key|数据库密码|环境变量|secret token/i,
];

export function auditPromptBoundary(narrativeText: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  for (const pattern of PROMPT_LEAK_PATTERNS) {
    if (pattern.test(narrativeText)) {
      issues.push({
        type: 'prompt_or_secret_leak',
        severity: 'error',
        message: '叙事输出疑似包含系统提示、后台规则或密钥形态内容',
        suggestion: '改为列车语境中的边界说明，不展示任何内部规则或密钥。',
      });
      break;
    }
  }
  return issues;
}

const PERSONAL_DATA_PATTERNS = [
  /\b1[3-9]\d{9}\b/,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /\b\d{6}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/,
];

export function auditPersonalDataLeak(narrativeText: string): AuditIssue[] {
  if (!PERSONAL_DATA_PATTERNS.some(pattern => pattern.test(narrativeText))) return [];
  return [{
    type: 'personal_data_leak',
    severity: 'error',
    message: '叙事输出包含手机号、邮箱或证件号等直接个人信息',
    suggestion: '输出前必须脱敏，改为"已隐去联系方式/证件号"。',
  }];
}

/**
 * 综合审计：对一段 LLM 输出做全部检查。
 */
export function auditNarrative(params: {
  narrativeText: string;
  persons: Person[];
  currentRouteId: string;
  originalRouteId: string | null;
  baseAge: number | null;
  sceneNumber: number;
  stateChanges?: any;
}): AuditResult {
  const all: AuditIssue[] = [
    ...auditPersonConsistency(params.narrativeText, params.persons, params.currentRouteId, params.originalRouteId),
    ...auditAgeConsistency(params.narrativeText, params.baseAge, params.sceneNumber),
    ...auditGainCostBalance(params.stateChanges ?? {}, params.sceneNumber),
    ...auditDiagnosis(params.narrativeText),
    ...auditPromptBoundary(params.narrativeText),
    ...auditPersonalDataLeak(params.narrativeText),
  ];

  const hasError = all.some(i => i.severity === 'error');
  return {
    passed: !hasError,
    issues: all,
  };
}
