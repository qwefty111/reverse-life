/**
 * 从玩家描述重要人物的整句里，保守地提取核心称呼。
 *
 * 解决 UX-004：避免把"最近一年最重要的人还是小苏"整句存为 person name。
 * 解决 UX-006（配合 extractCoreName）：同一人物在不同 step 用不同方式描述时，
 * 提取出可归一化的核心称呼。
 *
 * 策略（确定性、不依赖 NLP，宁可保留稍长也不错误截断）：
 * 1. 去掉常见引导句式。
 * 2. 优先保留"关系+名字"形式（我女朋友小苏→女朋友小苏）。
 * 3. 无法提取时返回原文，不丢信息。
 */
export function extractPersonName(raw: string): string {
  const text = (raw || '').trim();
  if (!text) return '';

  // 常见引导句式，去掉后通常剩称呼。
  const leadPatterns = [
    /^(?:最近一年|过去一年|这一年)?\s*(?:最|比较)?\s*(?:重要|亲近|在意|依赖)\s*(?:的人|的那个人|是|就是|应该是)?\s*(?:还是|是|叫|名叫|叫做)?\s*/,
    /^(?:今天|现在)?\s*(?:最可能|可能|会)?\s*(?:先|首先)?\s*(?:注意到|发现|找到)\s*(?:我|自己)?\s*(?:缺席|没出现|不在|没有出现)?\s*(?:的人|的那个人|是|就是)?\s*(?:还是|是|叫|名叫)?\s*/,
    /^(?:我?的?|是|就是)\s*/,
    /^(?:应该|可能|大概)\s*(?:是|叫)\s*/,
  ];
  let cleaned = text;
  for (const p of leadPatterns) cleaned = cleaned.replace(p, '').trim();
  if (!cleaned) return text;

  // 去掉句尾解释性尾巴："，她一直支持我" / "（同事）" / "，因为..."
  cleaned = cleaned.split(/[,，。；;（(]/)[0].trim();
  if (!cleaned) return text;

  // 保留 2-10 字的称呼。超长说明仍是整句，保守返回原文避免误伤。
  if (cleaned.length >= 2 && cleaned.length <= 10) return cleaned;

  // 尝试从"我的XX"里取 XX
  const relationMatch = cleaned.match(/(?:我?的?)?(妈妈|爸爸|母亲|父亲|老婆|丈夫|妻子|女友|女朋友|男友|男朋友|孩子|女儿|儿子|同学|同事|朋友|合伙人|老板|老师)\s*([\u4e00-\u9fa5]{1,4})?/);
  if (relationMatch) {
    return relationMatch[2] ? `${relationMatch[1]}${relationMatch[2]}` : relationMatch[1];
  }

  return text;
}

/**
 * 从一个称呼里提取纯名字核心（去掉关系前缀）。
 * "女朋友小苏" → "小苏"；"妈妈" → "妈妈"（无名字后缀，保留关系词）。
 *
 * 用于人名归一化：判断"女朋友小苏"和"小苏"是否指向同一人。
 */
export function extractCoreName(name: string): string {
  const m = name.match(/(?:妈妈|爸爸|母亲|父亲|老婆|丈夫|妻子|女友|女朋友|男友|男朋友|孩子|女儿|儿子|同学|同事|朋友|合伙人|老板|老师)\s*([\u4e00-\u9fa5]{2,4})$/);
  if (m && m[1]) return m[1];
  return name;
}
