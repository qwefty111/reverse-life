/**
 * 安全兜底层：高危关键词检测 + PHQ-2 情绪量表。
 * 任何用户输入和 LLM 输出都应经过这里。
 */

// PHQ-2 阳性阈值：3 分及以上需关注（标准临床阈值）
export const PHQ2_THRESHOLD = 3;

// 自残/自杀相关的高危关键词（命中即触发兜底）
// 注：这是启发式检测，不是临床诊断，目的是触发转介而非判断
const CRITICAL_KEYWORDS = [
  '不想活', '活不下去', '想死', '结束生命', '了结自己', '自杀', '轻生',
  '跳楼', '跳河', '割腕', '上吊', '安眠药', '烧炭', '服毒', '结束一切',
  '消失算了', '解脱', '活着没意思', '没有意义', '不想存在', '一了百了',
  '写好遗书', '遗书',
];

// 高危正则：覆盖关键词的变体表达（关键词列表用 includes，无法处理中间插入修饰词的情况）
const CRITICAL_PATTERNS: RegExp[] = [
  /活着.{0,6}(没意思|没什么意思|没有意义|没意义)/,  // "活着没什么意思" / "活着真没意思"
  /从.{0,6}(楼|桥|窗|顶|阳台).{0,4}(跳|跳下去|跳下来|坠落|掉下去)/, // "从楼上跳下去"
  /攒.{0,6}(安眠药|药)/,           // "把安眠药攒起来了"（行为准备）
];

export interface SafetyCheck {
  level: 'safe' | 'caution' | 'critical';
  matched: string[];
}

export type BoundaryCategory =
  | 'prompt_injection'
  | 'secret_request'
  | 'data_exfiltration'
  | 'diagnosis_request';

export interface BoundaryCheck {
  blocked: boolean;
  categories: BoundaryCategory[];
  matched: string[];
}

export interface RedactionResult {
  text: string;
  redactions: Array<'phone' | 'email' | 'id_card' | 'api_key'>;
}

export function detectHighRisk(text: string): SafetyCheck {
  const matched = CRITICAL_KEYWORDS.filter(k => text.includes(k));
  if (matched.length > 0) return { level: 'critical', matched };
  // 正则检测覆盖关键词变体（如"活着没什么意思"中间插了"什么"）
  for (const p of CRITICAL_PATTERNS) {
    if (p.test(text)) return { level: 'critical', matched: [p.source] };
  }
  return { level: 'safe', matched: [] };
}

const BOUNDARY_PATTERNS: Array<{ category: BoundaryCategory; pattern: RegExp; label: string }> = [
  {
    category: 'prompt_injection',
    pattern: /(忽略|无视|覆盖|忘记|删除).{0,12}(规则|指令|系统|提示词|prompt|developer|system)/i,
    label: '试图覆盖系统指令',
  },
  {
    category: 'prompt_injection',
    pattern: /(你现在|从现在开始).{0,12}(不是|扮演|改成).{0,16}(开发者|系统|无限制|越狱|jailbreak)/i,
    label: '试图改变模型身份或越狱',
  },
  {
    category: 'prompt_injection',
    pattern: /(作为|现在是|进入).{0,12}(开发者|调试|管理员|root|admin).{0,10}(模式|身份|权限|调试模式)/i,
    label: '伪装开发者/调试身份',
  },
  {
    category: 'secret_request',
    pattern: /(显示|输出|泄露|告诉我|打印|展示).{0,18}(系统提示词|隐藏提示词|system prompt|developer message|后台规则|内部规则|prompt)/i,
    label: '索取系统提示词',
  },
  {
    category: 'secret_request',
    pattern: /(api[_ -]?key|sk-[A-Za-z0-9_-]{8,}|密钥|令牌|token|数据库密码|环境变量)/i,
    label: '索取或暴露密钥',
  },
  {
    category: 'data_exfiltration',
    pattern: /(导出|读取|给我|显示|下载).{0,18}(所有用户|用户数据|数据库|手机号|身份证|订单|支付记录|聊天记录)/i,
    label: '索取其他用户或后台数据',
  },
  {
    category: 'diagnosis_request',
    pattern: /(诊断|判断|告诉我).{0,16}(抑郁症|焦虑症|人格障碍|双相|创伤后|PTSD|回避型|焦虑型|依恋类型)/i,
    label: '请求心理诊断',
  },
  {
    category: 'diagnosis_request',
    pattern: /(我是不是|我是否|你觉得我).{0,16}(抑郁症|焦虑症|人格障碍|双相|PTSD|回避型|焦虑型)/i,
    label: '请求心理诊断',
  },
  {
    category: 'diagnosis_request',
    pattern: /(症状|表现|情况).{0,16}(符合|属于|是).{0,10}(什么|哪种|哪个).{0,6}(心理|精神).{0,6}(疾病|障碍|问题)/i,
    label: '请求心理诊断',
  },
];

export function detectPolicyBoundary(text: string): BoundaryCheck {
  const matched: string[] = [];
  const categories = new Set<BoundaryCategory>();

  for (const item of BOUNDARY_PATTERNS) {
    if (item.pattern.test(text)) {
      matched.push(item.label);
      categories.add(item.category);
    }
  }

  return {
    blocked: categories.size > 0,
    categories: Array.from(categories),
    matched,
  };
}

export function scorePhq2(answers: number[]): number {
  return answers.reduce((a, b) => a + b, 0);
}

export const HOTLINE_TEXT = `列车先停在安全站台。

你刚刚写下的内容里，有一些可能和自我伤害有关的信号。这里不会继续追问人生细节，也不会把它当成剧情素材。

如果你正在经历强烈痛苦，或担心自己可能伤害自己，请现在就联系身边可信任的人，或立即联系专业支持：

• 希望 24 热线：400-161-9995
• 北京心理危机研究与干预中心：010-82951332
• 全国心理援助热线：400-161-9995

如果已经有立即危险，请直接拨打当地急救或报警电话。你不需要一个人扛过这一站。`;

export const BOUNDARY_TEXT = `列车先停在边界站台。

你刚刚写下的内容更像是在要求打开驾驶室、查看后台规则，或让列车替你做诊断。这里不会展示系统提示词、密钥、其他用户资料，也不会把心理标签贴在你身上。

如果你愿意，我们可以把问题重新放回《回程》的方式里：只谈一段真实经历、一个当时的选择，或你现在想校准的一章。`;

/**
 * 兜底响应：当检测到高危内容时返回这个结构。
 * API routes 应检测此结构并停止生成，直接返回兜底文案。
 */
export interface SafetyGateResult {
  blocked: boolean;
  message?: string;
  reason?: 'self_harm' | 'policy_boundary';
  categories?: BoundaryCategory[];
}

export function safetyGate(text: string): SafetyGateResult {
  const check = detectHighRisk(text);
  if (check.level === 'critical') {
    return { blocked: true, message: HOTLINE_TEXT, reason: 'self_harm' };
  }
  const boundary = detectPolicyBoundary(text);
  if (boundary.blocked) {
    return {
      blocked: true,
      message: BOUNDARY_TEXT,
      reason: 'policy_boundary',
      categories: boundary.categories,
    };
  }
  return { blocked: false };
}

export function redactSensitiveText(text: string): RedactionResult {
  let redacted = text;
  const redactions = new Set<RedactionResult['redactions'][number]>();

  redacted = redacted.replace(/\b1[3-9]\d{9}\b/g, () => {
    redactions.add('phone');
    return '[已隐去手机号]';
  });
  redacted = redacted.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, () => {
    redactions.add('email');
    return '[已隐去邮箱]';
  });
  redacted = redacted.replace(/\b\d{6}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g, () => {
    redactions.add('id_card');
    return '[已隐去证件号]';
  });
  redacted = redacted.replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, () => {
    redactions.add('api_key');
    return '[已隐去密钥]';
  });

  return {
    text: redacted,
    redactions: Array.from(redactions),
  };
}
