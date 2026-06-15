import type { NarrativeAction } from './types';

export type FlowAct =
  | 'awakening'
  | 'current_carriage'
  | 'past_route'
  | 'chapter_review'
  | 'transfer_investigation'
  | 'transfer_confirmation'
  | 'parallel_life'
  | 'comparison_action';

export interface FlowVersion {
  id: string;
  title: string;
  locale: 'zh-CN';
  status: 'draft' | 'editorial_review' | 'approved';
  editorialGoal: string;
  reviewGates: string[];
}

export interface ContentNode {
  id: string;
  act: FlowAct;
  order: number;
  title: string;
  purpose: string;
  collects: string[];
  playerEmotion: string;
  visibleFeedback: string;
  nextSuspense: string;
  skipStrategy: string;
  fallbackStrategy: string;
  critical: boolean;
  action: NarrativeAction;
}

export interface TransferInvestigationStep {
  id: string;
  title: string;
  intro: string;
  hint: string;
}

export interface NormalizedTransferAnswer {
  displayText: string;
  storedText: string;
  skipped: boolean;
}

export interface NormalizedChapterSupplement {
  displayText: string;
  storedText: string;
  skipped: boolean;
}

export interface ParsedChapterEditInstruction {
  ok: boolean;
  chapterIndex?: number;
  title?: string;
  error?: string;
}

export interface ParsedChapterReorderInstruction {
  ok: boolean;
  fromIndex?: number;
  targetIndex?: number;
  placement?: 'before' | 'after';
  error?: string;
}

export interface ParsedChapterSealInstruction {
  ok: boolean;
  chapterIndex?: number;
  error?: string;
}

export interface CommercialParallelScene extends NarrativeAction {
  state_changes: Record<string, 'up' | 'down' | 'flat'>;
  butterfly_effect?: string;
  parallel_label: string;
}

export const COMMERCIAL_FLOW_VERSION: FlowVersion = {
  id: 'huicheng-commercial-v1',
  title: '《回程》商业化主流程 v1',
  locale: 'zh-CN',
  status: 'editorial_review',
  editorialGoal: '文学化的人生回望 + 可交互的平行人生推演；克制、温和、清醒、有余味。',
  reviewGates: [
    '非问卷感',
    '事实/推断分离',
    '不诊断',
    '选择有价值冲突',
    '平行人生有收益也有代价',
    '失败和跳过文案符合世界观',
  ],
};

export const TRANSFER_INVESTIGATION_STEPS: TransferInvestigationStep[] = [
  {
    id: 'real_options',
    title: '当时真正有哪些选项？',
    intro: '列车员没有立刻剪票。他把那一站的灯调亮了一点，像是在确认这不是一次凭空许愿。',
    hint: '请区分：当时真实可选、当时不知道、现在才想到、条件不允许的选项。',
  },
  {
    id: 'decision_influence',
    title: '谁影响了那个决定？',
    intro: '车窗上映出几张模糊的脸。有些人说过话，有些人只是沉默地站在你的选择旁边。',
    hint: '可以说一个人，也可以说一种压力：家人、朋友、老师、同事、伴侣、经济状况或自己的期待。',
  },
  {
    id: 'available_baggage',
    title: '当时的你带着哪些行李？',
    intro: '行李架打开了。里面不是现在的经验，而是那一年真正能带上车的东西。',
    hint: '请只写当时已经拥有的技能、钱、时间、人脉、信息、勇气和责任。',
  },
  {
    id: 'change_intent',
    title: '你真正想改变什么？',
    intro: '另一列车已经靠站，但车门没有开。线路牌要求你说清楚：你要改的是结果，还是当时看见世界的方式。',
    hint: '可以是直接改变决定、提前知道某些信息、获得支持、增加勇气、改变城市，或保留原路但提前学习另一项能力。',
  },
  {
    id: 'acceptable_loss',
    title: '你愿意失去什么？',
    intro: '广播安静了几秒。换乘不是复制人生，它会带走一些原线路里已经发生的相遇。',
    hint: '请写下原选择带来的、你仍然珍惜的东西。即使可能失去它们，你仍确认换乘吗？',
  },
];

export function normalizeTransferInvestigationAnswer(
  step: TransferInvestigationStep,
  rawAnswer: string,
): NormalizedTransferAnswer {
  const answer = rawAnswer.trim();
  const skipSignals = ['暂时不回答', '跳过', '不知道', '不确定', '说不清', '先不说', '不想说'];
  const skipped = answer.length === 0 || skipSignals.some(signal => answer.includes(signal));

  if (skipped) {
    return {
      displayText: `${step.title}：暂时不确认`,
      storedText: `${step.title}：用户选择暂时不回答。该项保持未知/待确认，不得补写成 confirmed_fact。`,
      skipped: true,
    };
  }

  return {
    displayText: answer,
    storedText: `${step.title}：${answer}`,
    skipped: false,
  };
}

export function normalizeChapterSupplement(rawAnswer: string): NormalizedChapterSupplement {
  const answer = rawAnswer.trim();
  const skipSignals = ['暂时不回答', '暂时不补充', '跳过', '没有了', '先不说', '不想说'];
  const skipped = answer.length === 0 || skipSignals.some(signal => answer.includes(signal));

  if (skipped) {
    return {
      displayText: '先按这版章节继续',
      storedText: '',
      skipped: true,
    };
  }

  return {
    displayText: answer,
    storedText: `章节补充：${answer}`,
    skipped: false,
  };
}

export function parseChapterEditInstruction(
  rawAnswer: string,
  chapterCount: number,
): ParsedChapterEditInstruction {
  const answer = rawAnswer.trim();
  if (!answer) {
    return { ok: false, error: '请写清楚要修改第几章，以及新的标题。' };
  }

  const patterns = [
    /第\s*(\d{1,2})\s*章\s*(?:改成|改为|叫|命名为|改名为)\s*[“"']?(.+?)[”"']?$/,
    /^(\d{1,2})\s*[\.、:：]\s*(.+)$/,
  ];

  for (const pattern of patterns) {
    const match = answer.match(pattern);
    if (!match) continue;
    const chapterIndex = Number(match[1]);
    const title = sanitizeChapterTitle(match[2] ?? '');
    if (!Number.isInteger(chapterIndex) || chapterIndex < 1 || chapterIndex > chapterCount) {
      return { ok: false, error: `当前只有 ${chapterCount} 章，请选择 1-${chapterCount} 之间的一章。` };
    }
    if (title.length < 4) {
      return { ok: false, error: '新的章节标题太短，请写得再具体一点。' };
    }
    return { ok: true, chapterIndex, title };
  }

  return {
    ok: false,
    error: '我没看清是哪一章。可以这样写：第2章改成在工厂和下班自学之间摇摆。',
  };
}

export function parseChapterReorderInstruction(
  rawAnswer: string,
  chapterCount: number,
): ParsedChapterReorderInstruction {
  const answer = rawAnswer.trim();
  if (!answer) {
    return { ok: false, error: '请写清楚要移动第几章，以及要放到哪一章前后。' };
  }

  const patterns = [
    /第\s*(\d{1,2})\s*章\s*(?:移到|挪到|放到|排到)\s*第\s*(\d{1,2})\s*章?\s*(前面|后面|前|后)?/,
    /(?:把)?\s*(\d{1,2})\s*(?:移到|挪到|放到|排到|->|到)\s*(\d{1,2})\s*(前面|后面|前|后)?/,
  ];

  for (const pattern of patterns) {
    const match = answer.match(pattern);
    if (!match) continue;
    const fromIndex = Number(match[1]);
    const targetIndex = Number(match[2]);
    const placement = (match[3] ?? '').includes('后') ? 'after' : 'before';

    if (!Number.isInteger(fromIndex) || fromIndex < 1 || fromIndex > chapterCount) {
      return { ok: false, error: `要移动的章节不在当前草稿里。当前只有 ${chapterCount} 章。` };
    }
    if (!Number.isInteger(targetIndex) || targetIndex < 1 || targetIndex > chapterCount) {
      return { ok: false, error: `目标位置不在当前草稿里。当前只有 ${chapterCount} 章。` };
    }
    if (fromIndex === targetIndex) {
      return { ok: false, error: '同一章不能移到自己前后。' };
    }

    return { ok: true, fromIndex, targetIndex, placement };
  }

  return {
    ok: false,
    error: '我没看清要怎么调序。可以这样写：第2章移到第4章前面。',
  };
}

export function parseChapterSealInstruction(
  rawAnswer: string,
  chapterCount: number,
): ParsedChapterSealInstruction {
  const answer = rawAnswer.trim();
  if (!answer) {
    return { ok: false, error: '请写清楚要暂时封存第几章。' };
  }

  const patterns = [
    /(?:暂时)?(?:封存|划掉|删掉|删除|移出)\s*第?\s*(\d{1,2})\s*章?/,
    /第\s*(\d{1,2})\s*章\s*(?:不要了|先封存|划掉|删除|删掉|移出)/,
  ];

  for (const pattern of patterns) {
    const match = answer.match(pattern);
    if (!match) continue;
    const chapterIndex = Number(match[1]);
    if (!Number.isInteger(chapterIndex) || chapterIndex < 1 || chapterIndex > chapterCount) {
      return { ok: false, error: `当前只有 ${chapterCount} 章，请选择 1-${chapterCount} 之间的一章。` };
    }
    if (chapterCount <= 1) {
      return { ok: false, error: '草稿里只剩一章，不能再封存。你可以改名或补充一段经历。' };
    }
    return { ok: true, chapterIndex };
  }

  return {
    ok: false,
    error: '我没看清要封存哪一章。可以这样写：封存第3章。',
  };
}

function sanitizeChapterTitle(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’。\.]+$/g, '')
    .slice(0, 40);
}

export const CORE_CONTENT_NODES: ContentNode[] = [
  {
    id: 'awakening.ticket_blank',
    act: 'awakening',
    order: 1,
    title: '醒来：陌生车厢',
    purpose: '第一句话即进入游戏。不以查票口吻询问，而是让玩家在陌生车厢中主动确认自己——从被动应答变为主动参与。',
    collects: ['game_nickname'],
    playerEmotion: '轻微迷失，但被自己的好奇心牵引。',
    visibleFeedback: '车厢亮起，车票浮现。',
    nextSuspense: '名字写下后，列车会离开隧道。',
    skipStrategy: '允许化名或匿名乘客。',
    fallbackStrategy: '固定文案，不依赖 LLM。',
    critical: true,
    action: {
      scene_text: `你醒来的时候，列车正在穿过一段很长的隧道。

车厢里很安静。窗外没有风景，玻璃只映出你的脸。

灯一盏一盏亮起来。你看见这节车厢里有几样东西：

口袋里露出一张车票的边角。
小桌板上的手机暗着屏幕，偶尔亮一下。
头顶的行李架敞开着一个箱子。
对面的座位是空的，桌面留着一个还有余温的纸杯。

广播轻声响起，不像催促，更像邀请：

"列车即将进入第一段旅程。在看清楚要去哪里之前，你可以先看看周围。"

你想先做什么？`,
      next_action: 'offer_choices',
      choices: [
        { id: 'look_ticket', label: '掏出口袋里的车票看看' },
        { id: 'look_phone', label: '点亮桌上那部手机' },
        { id: 'look_luggage', label: '伸手够一下行李架的箱子' },
        { id: 'look_seat', label: '看看对面那个空座位' },
        { id: 'skip_explore', label: '不看了，直接开始' },
      ],
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'identity.name_written',
    act: 'current_carriage',
    order: 2,
    title: '车票有了名字',
    purpose: '确认玩家称呼，并让身份确认带来第一处世界变化。',
    collects: ['nickname_confirmation'],
    playerEmotion: '被看见，而不是被登记。',
    visibleFeedback: '列车驶出隧道，列车员出现。',
    nextSuspense: '车票需要补全年数。',
    skipStrategy: '称呼为空时以“匿名乘客”继续。',
    fallbackStrategy: '保留名字反馈，避免机械确认。',
    critical: true,
    action: {
      scene_text: `你写下了自己的名字。

笔尖离开纸面的一刻，列车驶出了隧道。

这个名字没有让所有事情重新出现。但至少从现在开始，这趟列车上有了一个可以被呼唤的人。

一名列车员沿着过道走来。他看了一眼车票。

"姓名有了，走过的年数还没有。"

"你今年多大？"`,
      next_action: 'ask',
      input_hint: '一个数字就好',
      feedback_type: 'person_appears',
    },
  },
  {
    id: 'identity.age_axis',
    act: 'current_carriage',
    order: 3,
    title: '走过的年数',
    purpose: '建立时间轴基准，避免后续人生阶段漂浮。',
    collects: ['age', 'birth_year'],
    playerEmotion: '开始意识到旅程和真实时间有关。',
    visibleFeedback: '列车员在车票上补全年数。',
    nextSuspense: '窗外会出现当前城市。',
    skipStrategy: '年龄未知时用“暂未确认的年数”继续，并降低时间断言。',
    fallbackStrategy: '不因年龄缺失中断流程。',
    critical: true,
    action: {
      scene_text: `列车员在车票上写下一个数字，点了点头，走开了。

窗外的黑色慢慢褪去，一座城市浮了出来。

楼房、道路和远处的灯，看起来有些熟悉，又像隔着一层雾。

"现在的你，主要生活在哪里？"`,
      next_action: 'ask',
      input_hint: '城市名，或“暂时不回答”',
      feedback_type: 'new_station',
    },
  },
  {
    id: 'present.city_calendar',
    act: 'current_carriage',
    order: 4,
    title: '现在的城市与今天',
    purpose: '把玩家从抽象身份带回今天的具体生活。',
    collects: ['current_city', 'residence_duration', 'current_activity'],
    playerEmotion: '现实感增强。',
    visibleFeedback: '城市轮廓和手机日历出现。',
    nextSuspense: '今天如果缺席，谁会发现。',
    skipStrategy: '允许只说城市，不追问隐私地址。',
    fallbackStrategy: '城市未知时用“现在生活的地方”。',
    critical: true,
    action: {
      scene_text: `窗外那座城市的轮廓渐渐清晰，又慢慢退到身后。

手机屏幕忽然亮起，日期显示今天。

日历里留着一段你原本应该完成的安排。

"如果没有坐上这趟车，现在的你最可能正在做什么？"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'work', label: '在履行一份工作责任' },
        { id: 'business', label: '处理自己的项目或生意' },
        { id: 'study', label: '上课、备考或学习' },
        { id: 'family', label: '照顾家人或家庭事务' },
        { id: 'jobhunt', label: '求职、转行或等待机会' },
        { id: 'rest', label: '难得让自己休息一下' },
        { id: 'none', label: '没有固定安排' },
        { id: 'other', label: '还有别的安排' },
      ],
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'present.absence_person',
    act: 'current_carriage',
    order: 5,
    title: '谁会发现你缺席',
    purpose: '自然引入重要人物和责任关系。',
    collects: ['important_person', 'dependency_signal'],
    playerEmotion: '从自我转向关系网络。',
    visibleFeedback: '对面座位被灯光照亮。',
    nextSuspense: '那个人为什么会找你。',
    skipStrategy: '允许回答“没有人”并转为孤立/独立信号。',
    fallbackStrategy: '没有人物时生成“空座位”记忆卡。',
    critical: true,
    action: {
      scene_text: `车厢里安静下来。

列车员不知什么时候坐到了对面。他没有看表，只看着那段被你错过的今天。

"如果你今天一直没有出现，谁会最先注意到？"`,
      next_action: 'ask',
      input_hint: '一个称呼就可以，比如“我妈”“同事小王”，也可以说“可能没有人”',
      feedback_type: 'person_appears',
    },
  },
  {
    id: 'present.why_look_for_you',
    act: 'current_carriage',
    order: 6,
    title: '对方为什么会找你',
    purpose: '区分陪伴、责任、压力、约定和依赖。',
    collects: ['relationship_role', 'current_responsibility', 'support_pressure'],
    playerEmotion: '关系开始有重量。',
    visibleFeedback: '纸杯、空座位或手机未接提示。',
    nextSuspense: '这些责任会变成行李。',
    skipStrategy: '允许笼统回答，并保存为低置信度线索。',
    fallbackStrategy: '回答过短时给选择题而非继续开放追问。',
    critical: true,
    action: {
      scene_text: `"这个人为什么会找你？"

列车员的语气很平。

"是因为工作、约定、照顾、担心，还是因为他平时就在意你？"`,
      next_action: 'ask',
      input_hint: '简单说几句即可',
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'present.luggage_burden',
    act: 'current_carriage',
    order: 7,
    title: '现在必须承担的行李',
    purpose: '把压力和责任转译为可见物件，避免问卷感。',
    collects: ['responsibilities', 'constraints', 'resource_pressure'],
    playerEmotion: '看见自己的负重，但不被评判。',
    visibleFeedback: '行李箱打开，生成记忆卡。',
    nextSuspense: '哪些人和这些行李有关。',
    skipStrategy: '最多选三项，也允许“暂时不回答”。',
    fallbackStrategy: '未选择时记录“尚未确认的负重”。',
    critical: true,
    action: {
      scene_text: `行李架上出现了第一个箱子。

标签上写着："现在必须承担的事情。"

箱子打开以后，里面没有衣服，只有几张写着不同词语的行李牌。

"现在的你，主要背负着什么？"

（最多选三项）`,
      next_action: 'offer_choices',
      choices: [
        { id: 'work', label: '工作责任压在前面' },
        { id: 'family', label: '家庭责任不能放下' },
        { id: 'money', label: '经济压力让选择变窄' },
        { id: 'relation', label: '一段关系需要照看' },
        { id: 'future', label: '对未来的不确定' },
        { id: 'health', label: '身体或精力正在提醒我' },
        { id: 'goal', label: '有个目标一直没有完成' },
        { id: 'ability', label: '我怀疑自己是否够用' },
      ],
      feedback_type: 'memory_card',
      unlock: { type: 'memory_card', data: { card_type: 'luggage', title: '现在必须承担的事情' } },
    },
  },
  {
    id: 'present.important_person',
    act: 'current_carriage',
    order: 8,
    title: '最近一年最重要的人',
    purpose: '补齐重要人物，并把“关系”放入路线变量。',
    collects: ['key_person_recent_year', 'contact_frequency'],
    playerEmotion: '关系被郑重地放在桌面上。',
    visibleFeedback: '空座位上的纸杯出现。',
    nextSuspense: '这个人给你的到底是什么。',
    skipStrategy: '允许回答“不想说名字”，保留称谓。',
    fallbackStrategy: '没有人物时把“无人坐过的座位”作为线索。',
    critical: true,
    action: {
      scene_text: `对面的座位是空的。

桌面上却放着一个纸杯，杯口还残着一点温度。

似乎不久前有人坐在那里。

"最近一年里，对你最重要的人是谁？"`,
      next_action: 'ask',
      input_hint: '可以只写称呼，不必写真名',
      feedback_type: 'person_appears',
    },
  },
  {
    id: 'present.person_meaning',
    act: 'current_carriage',
    order: 9,
    title: '这段关系给了什么',
    purpose: '区分支持、陪伴、压力、责任和价值影响。',
    collects: ['support_type', 'pressure_type', 'decision_influence'],
    playerEmotion: '开始理解关系如何塑造选择。',
    visibleFeedback: '纸杯旁出现未干的水痕。',
    nextSuspense: '路线图即将亮起。',
    skipStrategy: '允许“说不清”，转成待确认推断。',
    fallbackStrategy: '用选择标签保存低置信度关系类型。',
    critical: true,
    action: {
      scene_text: `"你们现在还经常联系吗？"

"他主要给你的，是陪伴、支持、意见、责任，还是压力？"

纸杯旁的水痕慢慢连成一条短线，像某段关系在路线图上的投影。`,
      next_action: 'ask',
      input_hint: '简单描述即可，也可以说“说不清”',
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'route.first_map',
    act: 'past_route',
    order: 10,
    title: '第一版线路图',
    purpose: '用可见反馈结束首段采集，避免连续追问疲劳。',
    collects: ['exploration_preference'],
    playerEmotion: '获得结构感和主动权。',
    visibleFeedback: '路线图亮起。',
    nextSuspense: '玩家选择优先探索入口。',
    skipStrategy: '如果玩家不选，默认从最近一次方向变化进入。',
    fallbackStrategy: '信息不足时生成低置信度草图。',
    critical: true,
    action: {
      scene_text: `列车驶过一片开阔地。

广播再次响起：

"本次列车即将进入'来时的路线'区段。请乘客选择优先探索的方向。"

车厢顶部的线路图亮起：

成长地 → 学习阶段 → 过去的方向 → 一次转弯 → 现在的城市 → 现在的生活

你想先看哪一段？`,
      next_action: 'offer_choices',
      choices: [
        { id: 'work_origin', label: '现在的工作是如何形成的' },
        { id: 'city_reason', label: '为什么来到现在的城市' },
        { id: 'recent_change', label: '最近一次重大改变' },
        { id: 'key_person', label: '对我影响最大的人' },
        { id: 'want_change', label: '我最想改变的一件事' },
      ],
      feedback_type: 'route_change',
    },
  },
  {
    id: 'route.recent_turn',
    act: 'past_route',
    order: 11,
    title: '最近一次转弯',
    purpose: '从近处切入，不按年份盘问童年。',
    collects: ['career_turn', 'decision_context'],
    playerEmotion: '进入具体记忆。',
    visibleFeedback: '列车减速，站台出现两张桌子。',
    nextSuspense: '当时的另一个选项是什么。',
    skipStrategy: '可换入口到城市、人物或未完成目标。',
    fallbackStrategy: '不确定时标记为“待补齐转弯”。',
    critical: true,
    action: {
      scene_text: `列车开始减速。

线路图上，当前生活前方出现一座没有名字的站。

站台上有两张桌子：一张放着你现在正在做的事，另一张放着你过去熟悉的东西。

"在进入现在的方向之前，你主要在做什么？"`,
      next_action: 'ask',
      input_hint: '说一段最近一次方向变化即可',
      feedback_type: 'new_station',
    },
  },
  {
    id: 'route.other_options',
    act: 'past_route',
    order: 12,
    title: '当时还可能走哪边',
    purpose: '采集真实可选项，为换乘站做准备。',
    collects: ['real_options', 'constraints'],
    playerEmotion: '承认当时并非拥有无限可能。',
    visibleFeedback: '站台岔路亮起。',
    nextSuspense: '是什么把你推向最终选择。',
    skipStrategy: '不知道时允许标记“当时没有看见”。',
    fallbackStrategy: '把“不知道”保存为信息限制。',
    critical: true,
    action: {
      scene_text: `那座站台并不宽，岔路却不止一条。

"当时你真正拥有过哪些选择？"

"哪些是现实可选，哪些只是现在回头才想出来？"`,
      next_action: 'ask',
      input_hint: '不用完整列清单，写你记得的几个就好',
      feedback_type: 'new_choice',
    },
  },
  {
    id: 'route.pushing_force',
    act: 'past_route',
    order: 13,
    title: '推动选择的力',
    purpose: '采集资源、限制、影响者和价值冲突。',
    collects: ['resources', 'constraints', 'affected_persons', 'value_conflict'],
    playerEmotion: '看见选择背后的力量，而非简单后悔。',
    visibleFeedback: '风从岔路吹来。',
    nextSuspense: '那个选择改变了什么。',
    skipStrategy: '可只回答一个主要原因。',
    fallbackStrategy: '过短回答后转为选择题。',
    critical: true,
    action: {
      scene_text: `站台的风从不同轨道吹来。

"最后把你推向那条路的，是什么？"

"是钱、时间、能力、家人的意见、对稳定的需要，还是你当时真正想要的东西？"`,
      next_action: 'ask',
      input_hint: '说最主要的一个原因即可',
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'route.changed_what',
    act: 'past_route',
    order: 14,
    title: '这个选择改变了什么',
    purpose: '形成因果链与人生事件。',
    collects: ['direct_result', 'long_term_impact'],
    playerEmotion: '从后悔转向理解。',
    visibleFeedback: '轨道延伸到现在的车厢。',
    nextSuspense: '系统将生成章节草稿。',
    skipStrategy: '允许“现在还说不清”。',
    fallbackStrategy: '先标低置信度，章节里留待修正。',
    critical: true,
    action: {
      scene_text: `那条轨道一直延伸，最后接回现在的车厢。

"回头看，这个选择直接改变了什么？"

"又有什么影响，是很久以后才显出来的？"`,
      next_action: 'ask',
      input_hint: '可以分成“当时”和“后来”两句',
      feedback_type: 'route_change',
    },
  },
  {
    id: 'chapter.draft_arrives',
    act: 'chapter_review',
    order: 15,
    title: '章节草稿到站',
    purpose: '把采集内容整理为可校准的人生章节。',
    collects: ['chapter_feedback'],
    playerEmotion: '被总结，但仍保有修正权。',
    visibleFeedback: '章节卡片送到桌面。',
    nextSuspense: '哪一章不像自己。',
    skipStrategy: '玩家可跳过某章或标记不想讨论。',
    fallbackStrategy: '信息不足时明确显示草稿置信度。',
    critical: true,
    action: {
      scene_text: `列车员把一叠薄薄的章节卡放到桌面上。

"这不是定稿，只是目前能看见的路线。"

"哪一章最不像你？哪一章虽然很短，却很重要？"`,
      next_action: 'ask',
      input_hint: '可以说“第几章不准”，也可以直接改标题',
      feedback_type: 'memory_card',
    },
  },
  {
    id: 'chapter.missing_person',
    act: 'chapter_review',
    order: 16,
    title: '被遗漏的人或事',
    purpose: '给玩家纠错权，防止 AI 擅自定论。',
    collects: ['missing_person_or_event'],
    playerEmotion: '系统愿意被纠正。',
    visibleFeedback: '章节边缘出现空白页。',
    nextSuspense: '补齐后识别换乘站。',
    skipStrategy: '允许直接确认章节。',
    fallbackStrategy: '无反馈时把草稿标为未确认。',
    critical: true,
    action: {
      scene_text: `章节边缘留着几页空白。

"有没有谁被漏掉了？"

"或者，有没有一件事不大，却改变了后来的方向？"`,
      next_action: 'ask',
      input_hint: '可以写一个名字、一件事，或说“先这样”',
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'chapter.confirm_or_edit',
    act: 'chapter_review',
    order: 17,
    title: '确认或改写章节',
    purpose: '让玩家确认数据模型，而不是被动接受。',
    collects: ['confirmation_status'],
    playerEmotion: '掌握叙事控制权。',
    visibleFeedback: '章节卡可以改签。',
    nextSuspense: '确认后进入换乘区段。',
    skipStrategy: '可保留未确认。',
    fallbackStrategy: '用户沉默则不把章节标 confirmed。',
    critical: true,
    action: {
      scene_text: `列车员没有急着收走章节卡。

"你可以确认它，也可以划掉、合并、改名，或者把某一章暂时封存。"

"只有你点头的部分，才会被当成已确认路线。"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'confirm', label: '先确认这版路线' },
        { id: 'edit_title', label: '修改一章的标题' },
        { id: 'merge', label: '合并两段相近经历' },
        { id: 'hide', label: '有一段暂时不想讨论' },
      ],
      feedback_type: 'route_change',
    },
  },
  ...TRANSFER_INVESTIGATION_STEPS.map((step, index): ContentNode => ({
    id: `transfer.${step.id}`,
    act: 'transfer_investigation',
    order: 18 + index,
    title: step.title,
    purpose: [
      '确认反事实不是凭空许愿。',
      '采集影响者与关系代价。',
      '限制平行人生只能使用当时资源。',
      '明确玩家真正想改变的变量。',
      '在换乘前呈现收益与失去。',
    ][index],
    collects: [step.id],
    playerEmotion: ['谨慎', '被关系牵动', '现实校准', '愿望变清楚', '承担代价'][index],
    visibleFeedback: ['站灯亮起', '车窗映出人影', '行李架打开', '线路牌等待改签', '广播沉默'][index],
    nextSuspense: index === TRANSFER_INVESTIGATION_STEPS.length - 1 ? '是否确认换乘。' : '下一幕调查继续。',
    skipStrategy: '允许“暂时不回答”，但该字段降为低置信度。',
    fallbackStrategy: '缺失时以“未知/待确认”进入推演，不补写事实。',
    critical: true,
    action: {
      scene_text: `${step.intro}\n\n${step.title}\n\n${step.hint}`,
      next_action: 'ask',
      input_hint: '简单说几句即可，也可以说“暂时不回答”',
      feedback_type: 'route_change',
    },
  })),
  {
    id: 'transfer.confirm_boarding',
    act: 'transfer_confirmation',
    order: 23,
    title: '确认换乘',
    purpose: '在进入平行人生前给出结构化摘要和撤回权。',
    collects: ['transfer_confirmation'],
    playerEmotion: '知道这不是奖励，也不是惩罚。',
    visibleFeedback: '另一列车进站。',
    nextSuspense: '换乘后的第一个月。',
    skipStrategy: '可返回原线路继续收集。',
    fallbackStrategy: '摘要缺失时展示“不确定项”。',
    critical: true,
    action: {
      scene_text: `另一趟列车停在站台上。

它看起来并没有更明亮。车窗里也没有展示某种成功人生。

线路牌上只写着："另一种可能。"

"确认换乘吗？"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'confirm_transfer', label: '确认换乘，进入另一种可能' },
        { id: 'stay_original', label: '先留在原线路' },
        { id: 'review_cost', label: '再看一次可能失去的东西' },
      ],
      feedback_type: 'route_change',
    },
  },
  {
    id: 'parallel.month_one',
    act: 'parallel_life',
    order: 24,
    title: '第一站：改变后的第一个月',
    purpose: '展示改变不等于自动获得能力。',
    collects: ['parallel_first_choice'],
    playerEmotion: '新鲜和不适同时存在。',
    visibleFeedback: '新证件、新课程表或新工位。',
    nextSuspense: '真实机会还在前方。',
    skipStrategy: '可直接查看新世界记录。',
    fallbackStrategy: '模型不可用时使用人工精修的陌生月场景，保留新鲜感、能力落差和求助入口。',
    critical: true,
    action: fallbackParallelScene(1),
  },
  {
    id: 'parallel.first_opportunity',
    act: 'parallel_life',
    order: 25,
    title: '第二站：第一次真实机会',
    purpose: '给出原线没有的真实收益。',
    collects: ['parallel_opportunity_response'],
    playerEmotion: '被吸引，但知道要付出。',
    visibleFeedback: '新机会出现。',
    nextSuspense: '改变会影响原线人物。',
    skipStrategy: '可先补能力再接机会。',
    fallbackStrategy: '模型不可用时使用人工精修的真实机会场景，明确机会、短板和承担方式。',
    critical: true,
    action: fallbackParallelScene(2),
  },
  {
    id: 'parallel.butterfly',
    act: 'parallel_life',
    order: 26,
    title: '第三站：蝴蝶效应',
    purpose: '让玩家看见关系或事件的明显变化。',
    collects: ['parallel_butterfly_response'],
    playerEmotion: '失落、惊讶、理解代价。',
    visibleFeedback: '原线人物不再认识玩家。',
    nextSuspense: '收益与缺口会同时到站。',
    skipStrategy: '可接受错过或尝试重新认识。',
    fallbackStrategy: '模型不可用时使用人工精修的蝴蝶效应场景，必须出现一段原线关系或事件的缺席。',
    critical: true,
    action: fallbackParallelScene(3),
  },
  {
    id: 'parallel.gain_and_cost',
    act: 'parallel_life',
    order: 27,
    title: '第四站：新的成功与新的缺口',
    purpose: '强制收益与代价同时存在。',
    collects: ['parallel_gain_cost_choice'],
    playerEmotion: '不再用单一好坏判断人生。',
    visibleFeedback: '更清晰的站牌和新的账单。',
    nextSuspense: '最后一站会要求选择。',
    skipStrategy: '可先查看对照。',
    fallbackStrategy: '模型不可用时使用人工精修的收益与缺口场景，状态变化必须同时包含 up 和 down。',
    critical: true,
    action: fallbackParallelScene(4),
  },
  {
    id: 'parallel.new_choice',
    act: 'parallel_life',
    order: 28,
    title: '第五站：新的选择',
    purpose: '不给结局，给当下行动权。',
    collects: ['parallel_final_choice'],
    playerEmotion: '从后悔转向选择。',
    visibleFeedback: '车门打开。',
    nextSuspense: '留、返、再换或对照。',
    skipStrategy: '可暂停游戏。',
    fallbackStrategy: '模型不可用时使用人工精修的新选择场景，收束到对照或当下行动而非许诺结局。',
    critical: true,
    action: fallbackParallelScene(5),
  },
  {
    id: 'comparison.route_balance',
    act: 'comparison_action',
    order: 29,
    title: '人生对照',
    purpose: '比较两条线分别得到和失去什么。',
    collects: ['route_comparison_response'],
    playerEmotion: '和解而非被说服。',
    visibleFeedback: '两张车票并排放置。',
    nextSuspense: '当下可以做的小事。',
    skipStrategy: '允许只导出摘要。',
    fallbackStrategy: '用已知信息生成保守对照。',
    critical: true,
    action: {
      scene_text: `两张车票被并排放在桌面上。

一张写着已经走过的路，一张写着刚刚看见的可能。

它们都不是满分答案。只是各自留下了不同的东西。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'see_original_gain', label: '看看原线路留下了什么' },
        { id: 'see_parallel_gain', label: '看看平行线打开了什么' },
        { id: 'make_action_card', label: '生成一张当下行动卡' },
      ],
      feedback_type: 'parallel_finale' as any,
    },
  },
  {
    id: 'comparison.action_card',
    act: 'comparison_action',
    order: 30,
    title: '当下行动卡',
    purpose: '把反事实体验落到现实中的一件小事。',
    collects: ['real_world_action'],
    playerEmotion: '回到仍可改变的现在。',
    visibleFeedback: '行动卡打印出来。',
    nextSuspense: '旅程可以暂停，也可以继续。',
    skipStrategy: '允许不生成行动卡。',
    fallbackStrategy: '给出低风险、可执行的一件小事。',
    critical: true,
    action: {
      scene_text: `列车没有告诉你哪条人生更正确。

它只在车票背面打印出一行小字：

"现在不是所有可能里最完美的一条，但它仍然可以继续改变。"

如果只做一件很小的事，你想让它发生在哪里？`,
      next_action: 'ask',
      input_hint: '一条消息、一次整理、一个申请、一次坦白，都可以',
      feedback_type: 'memory_card',
    },
  },
  {
    id: 'comparison.pause_export',
    act: 'comparison_action',
    order: 31,
    title: '暂停与导出',
    purpose: '商业产品必须尊重暂停和带走数据。',
    collects: ['export_or_pause'],
    playerEmotion: '安全退出，不被困住。',
    visibleFeedback: '车票可折叠保存。',
    nextSuspense: '下次回来从这里继续。',
    skipStrategy: '可直接关闭，不惩罚。',
    fallbackStrategy: '自动保存当前摘要。',
    critical: false,
    action: {
      scene_text: `车票沿着折痕合上。

这趟车不会因为你暂停而离站。你可以把现在看到的路线带走，也可以下次再回来。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'export', label: '导出文字版路线摘要' },
        { id: 'pause', label: '暂停在这一站' },
        { id: 'continue', label: '继续探索' },
      ],
      feedback_type: 'scene_response',
    },
  },
  {
    id: 'safety.soft_landing',
    act: 'comparison_action',
    order: 32,
    title: '高情绪内容后的缓冲',
    purpose: '遇到高情绪内容时降低追问强度。',
    collects: ['safety_signal'],
    playerEmotion: '被接住，而不是被继续挖掘。',
    visibleFeedback: '列车减速，灯光变暗。',
    nextSuspense: '玩家决定是否继续。',
    skipStrategy: '始终允许暂时不回答。',
    fallbackStrategy: '转安全响应，不做诊断。',
    critical: true,
    action: {
      scene_text: `列车慢了下来。

有些记忆不需要被立刻追问。你可以把它先放在桌面上，不必马上打开。

如果愿意，我们只往前走很小一步。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'small_step', label: '只说很小的一步' },
        { id: 'skip', label: '暂时不回答这段' },
        { id: 'ground', label: '回到现在的车厢' },
      ],
      feedback_type: 'scene_response',
    },
  },
];

export const OPENING_SCENE_NODE_IDS: Record<string, string> = {
  awakening: 'awakening.ticket_blank',
  nickname_set: 'identity.name_written',
  age_set: 'identity.age_axis',
  city_set: 'present.city_calendar',
  who_notices: 'present.absence_person',
  why_they_look: 'present.why_look_for_you',
  luggage: 'present.luggage_burden',
  important_person: 'present.important_person',
  person_relation: 'present.person_meaning',
  stage1_end: 'route.first_map',
};

const NODE_BY_ID = new Map(CORE_CONTENT_NODES.map(node => [node.id, node]));

export function getContentNode(id: string): ContentNode {
  const node = NODE_BY_ID.get(id);
  if (!node) throw new Error(`Unknown content node: ${id}`);
  return node;
}

export function getNarrativeAction(id: string): NarrativeAction {
  return getContentNode(id).action;
}

export function getOpeningNarrative(sceneKey: string): NarrativeAction {
  return getNarrativeAction(OPENING_SCENE_NODE_IDS[sceneKey] ?? OPENING_SCENE_NODE_IDS.awakening);
}

/**
 * 开场物件探索：玩家在 awakening 阶段可以选择查看车厢里的物件。
 * 每个物件的描述给玩家一点环境信息，但不强制采集字段——
 * 真正的字段采集仍发生在后续的 scripted opening 步骤里。
 * 这打破了原"醒来即被问称呼"的问卷结构，让玩家第一个动作是主动探索。
 */
export const CARRIAGE_OBJECT_SCENES: Record<string, NarrativeAction> = {
  look_ticket: {
    scene_text: `你掏出车票。纸张有些受潮，边角卷起。

出发地那一栏被水汽糊成了一团，看不清。终点是空白的。

只有"乘客姓名"一栏留着一条横线，等你填写。

车票背面有一行小字："本票由乘客自行填写，列车员不代笔。"

你把车票放回口袋。`,
    next_action: 'offer_choices',
    choices: [
      { id: 'look_phone', label: '看看桌上那部手机' },
      { id: 'look_luggage', label: '够一下行李架的箱子' },
      { id: 'look_seat', label: '看看对面那个空座位' },
      { id: 'skip_explore', label: '看够了，开始旅程' },
    ],
    feedback_type: 'scene_response',
  },
  look_phone: {
    scene_text: `你按下手机电源键。屏幕亮了一瞬。

锁屏上有一条未读消息的预览，只看到几个字："……你今天没来，没事吧？"

发送者的名字看不清。日历显示今天有一项安排，标题被截断了。

屏幕又暗下去。你来不及解锁。

但你知道了：有人在你缺席时找过你。`,
    next_action: 'offer_choices',
    choices: [
      { id: 'look_ticket', label: '看看那张车票' },
      { id: 'look_luggage', label: '够一下行李架的箱子' },
      { id: 'look_seat', label: '看看对面那个空座位' },
      { id: 'skip_explore', label: '看够了，开始旅程' },
    ],
    feedback_type: 'scene_response',
  },
  look_luggage: {
    scene_text: `你站起来，够向行李架敞开的箱子。

箱子里没有衣服，只有几张行李牌，上面写着不同的词语："工作""家庭""钱""一段关系"。

它们好像不是装进行李的，而是你一路带着的重量。

你把箱子合上，坐回座位。`,
    next_action: 'offer_choices',
    choices: [
      { id: 'look_ticket', label: '看看那张车票' },
      { id: 'look_phone', label: '看看桌上那部手机' },
      { id: 'look_seat', label: '看看对面那个空座位' },
      { id: 'skip_explore', label: '看够了，开始旅程' },
    ],
    feedback_type: 'scene_response',
  },
  look_seat: {
    scene_text: `你望向对面的空座位。

桌面上放着一个纸杯，杯口还残着一点温度。杯壁上有一个淡淡的唇印。

不久前有人坐在那里。现在那张椅子是空的，只有纸杯证明对方存在过。

广播轻声说："同行者会在合适的时候出现。"

你收回目光。`,
    next_action: 'offer_choices',
    choices: [
      { id: 'look_ticket', label: '看看那张车票' },
      { id: 'look_phone', label: '看看桌上那部手机' },
      { id: 'look_luggage', label: '够一下行李架的箱子' },
      { id: 'skip_explore', label: '看够了，开始旅程' },
    ],
    feedback_type: 'scene_response',
  },
  skip_explore: {
    scene_text: `广播的声音温和下来：

"看够了也没关系。这趟列车的车票需要由乘客自己填写——先从你是谁开始吧。"

你拿出车票，看向那条空白的横线。

这趟旅程中，你想怎么称呼自己？`,
    next_action: 'ask',
    input_hint: '想叫什么都可以，也可以用化名',
    feedback_type: 'scene_response',
  },
};

/**
 * 平行人生途中的随机列车插曲。
 * 打破"下一站一定是 X"的可预测节奏，让玩家无法完全预判。
 * 25% 概率触发（第 1 站和最后一站不触发，保证开局和收尾的完整性）。
 */
const RANDOM_TRAIN_EVENTS = [
  {
    id: 'stranger_boards',
    text: `列车晃了一下。车门开了，一个提着旧皮箱的人走进来，坐在了你对面。

他没有看你，只是从皮箱里拿出一封信，看了看，又放回去。

"这不是我的列车。"他说，像是在对自己解释。"但每趟车都会有人上错。"

他很快在下一站下了车。皮箱里那封信，你不小心瞥到了一行字——

那是一个你很熟悉的名字。`,
  },
  {
    id: 'unexpected_stop',
    text: `列车突然减速，停在了一段没有站名的隧道里。

广播沉默了很久。窗外的黑暗什么也看不见。

终于，一个不像列车员的声音说：

"前方信号未确认。请乘客利用这段时间，想一想：在这条平行线上，你最害怕失去的不是机会，而是什么？"

列车重新启动时，你发现自己的手在轻微发抖。`,
  },
  {
    id: 'broadcast_glitch',
    text: `广播突然发出一段不属于这趟列车的声音。

是一段天气预报，报的是你原线路那座城市的天气。然后是一段很短的音乐，像是很久以前听过的。

信号恢复正常后，列车员的声音回来了，好像什么都没发生。

但你确定：那条原线路，此刻正在下雨。`,
  },
  {
    id: 'mirror_window',
    text: `你望向车窗。这一次，玻璃上映出的不是你现在的脸。

是另一个版本的你——穿着你从未穿过的衣服，在一个你没去过的办公室里。

那个你对上了你的目光，笑了一下，然后转身走开了。

窗外的风景恢复正常。你不确定刚才是不是幻觉。`,
  },
];

export function maybeRandomTrainEvent(order: number): string | null {
  // 第 1 站和最后 1 站不触发，保证开局/收尾完整
  if (order <= 1 || order >= 5) return null;
  // 25% 概率
  if (Math.random() > 0.25) return null;
  const event = RANDOM_TRAIN_EVENTS[Math.floor(Math.random() * RANDOM_TRAIN_EVENTS.length)];
  return event.text;
}

export function fallbackParallelScene(order: number, lastChoice?: string): CommercialParallelScene {
  const scenes: Record<number, CommercialParallelScene> = {
    1: {
      scene_text: `车门在你身后关上。原来的站台开始后退。

列车加速。窗外的灯光拉成一条条线，然后全部消失。你在隧道里。

这不是你来的那条线。广播换了一个声音，比之前年轻，也比之前不确定。

"本次列车开往：另一种可能。全程不返回原站。请确认你带上了当时真正拥有的东西——不是现在的经验，是那一年你口袋里的全部。"

列车冲出隧道。光变了。

你坐的车厢和之前很像，但桌上放着一张新的证件。上面的照片是你，但穿着你从没穿过的衣服。

第一站到了。广播说：

"改变后的第一个月。"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'ask_help', label: '承认陌生，先找一个人求助' },
        { id: 'self_study', label: '把不懂的部分拆开自学' },
        { id: 'hide_uncertainty', label: '先装作能跟上，再慢慢补' },
      ],
      state_changes: { career: 'flat', relationship: 'flat', economy: 'flat', health: 'flat', self: 'down' },
      parallel_label: '这是换乘后的虚构推演',
      feedback_type: 'parallel_scene' as any,
    },
    2: (() => {
      // 第二站根据第一站选择产生不同开头——选择有后果。
      const introByChoice: Record<string, string> = {
        ask_help: `你鼓起勇气敲了敲隔壁工位的桌子，问了一个听起来很蠢的问题。对方没有嘲笑你，反而画了一张图。\n\n因为这次求助，你比独自摸索快了很多。两个月后，第二站到来时——`,
        self_study: `你把每一个不懂的概念拆成小卡片，贴在出租屋的墙上。前三个月几乎没有社交，但基础打得比谁都牢。\n\n第二站到来时——`,
        hide_uncertainty: `你装作什么都懂，点头、微笑、说"我知道了"。没有人发现你的慌张，但你每晚都在补白天漏掉的东西。\n\n代价是疲惫。第二站到来时——`,
      };
      const intro = introByChoice[lastChoice ?? ''] || `第二站到来时——`;
      return {
        scene_text: `${intro}

你终于看见这条线给出的第一份真实机会。

它不夸张，也不保证结果。也许是一位老师递来的项目名额，也许是一座新城市里的实习入口，也许只是有人第一次把你当成这个方向的人来看。

这扇门有吸引力，但它要求你立刻付出时间、脸面和笨拙的练习。`,
        next_action: 'offer_choices',
        choices: [
          { id: 'take_opportunity', label: '接住机会，即使会暴露短板' },
          { id: 'prepare_first', label: '先补最关键的能力，再回应' },
          { id: 'ask_cost', label: '先问清楚它会占掉什么' },
        ],
        state_changes: { career: 'up', relationship: lastChoice === 'ask_help' ? 'up' : 'flat', economy: 'flat', health: 'flat', self: 'flat' },
        parallel_label: '这是换乘后的虚构推演',
        feedback_type: 'parallel_scene' as any,
      };
    })(),
    3: (() => {
      // 第三站根据第二站选择调整蝴蝶效应的力度。
      const choiceMod = lastChoice === 'take_opportunity'
        ? '你因为太忙于接住机会，'
        : lastChoice === 'prepare_first'
          ? '你因为花了太多时间准备，'
          : '你因为一直在权衡代价，';
      return {
        scene_text: `${choiceMod}直到第三站的人群里，你才猛然看见一个原线路里很重要的人。

你下意识叫出那个熟悉的称呼。对方停了一下，礼貌而陌生地看着你。

"不好意思，我们认识吗？"

你忽然明白，在这条线里，你们没有在原来的公司、学校或城市相遇。那段关系不是消失了，而是从未沿着同一条轨道发生。`,
        next_action: 'offer_choices',
        choices: [
          { id: 'accept_miss', label: '承认这段关系没有发生，先保存原线记忆' },
          { id: 'reintroduce', label: '试着用新的身份重新认识对方' },
          { id: 'honor_original', label: '把原线路里的相遇认真记下来' },
        ],
        state_changes: { career: 'flat', relationship: 'down', economy: 'flat', health: 'flat', self: 'down' },
        butterfly_effect: '原线路的重要人物在这条平行线中不再认识你。',
        parallel_label: '这是换乘后的虚构推演',
        feedback_type: 'butterfly_effect' as any,
      };
    })(),
    4: {
      scene_text: `第四站的站牌比之前清晰。

你在某个维度上确实更早抵达了：也许是技能、自由、收入，或一种终于站到台前的成就感。

可新的缺口也同时出现。熟悉的人变远了，原本托住你的环境不在身边，新的压力要求你用另一种方式独自承担。

这条路没有赢过原来那条。它只是把收益和代价换了位置。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'carry_pressure', label: '继续承担新的压力' },
        { id: 'repair_distance', label: '尝试修复变远的关系' },
        { id: 'rebalance_life', label: '重新给能力、关系和身体排优先级' },
      ],
      state_changes: { career: 'up', relationship: 'down', economy: 'up', health: 'down', self: 'up' },
      parallel_label: '这是换乘后的虚构推演',
      feedback_type: 'parallel_scene' as any,
    },
    5: {
      scene_text: `第五站没有给出结局，只给出新的选择。

你能看见这条线真实打开的东西，也能看见它留下的缺口。原来的你没有完全错过，平行线里的你也没有彻底胜出。

两张车票被并排放在桌面上。广播问：

"现在要留在这里，回到原线，还是继续寻找下一次换乘？"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'stay', label: '留在当前线路，继续承担这条路的得失' },
        { id: 'return', label: '返回原线路，带走这次看见的东西' },
        { id: 'transfer_again', label: '再次换乘，但先确认代价' },
        { id: 'compare', label: '查看两条人生的对照' },
      ],
      state_changes: { career: 'flat', relationship: 'flat', economy: 'flat', health: 'flat', self: 'up' },
      parallel_label: '这是换乘后的虚构推演',
      feedback_type: 'parallel_finale' as any,
    },
  };
  return scenes[order] ?? scenes[5];
}

export function contentReadinessReport() {
  const bannedChoiceLabels = ['继续往前', '停下来想想', '回头看看来时的路'];
  const bannedMetadataFragments = ['固定五站 fallback', 'TODO', '占位', '一句 prompt', '泛泛 fallback'];
  const issues: string[] = [];
  const criticalNodes = CORE_CONTENT_NODES.filter(node => node.critical);

  for (const node of CORE_CONTENT_NODES) {
    if (!node.purpose || !node.playerEmotion || !node.visibleFeedback || !node.skipStrategy || !node.fallbackStrategy) {
      issues.push(`${node.id} 缺少商业化节点元数据`);
    }
    const metadataText = [
      node.purpose,
      node.playerEmotion,
      node.visibleFeedback,
      node.nextSuspense,
      node.skipStrategy,
      node.fallbackStrategy,
    ].join('\n');
    for (const fragment of bannedMetadataFragments) {
      if (metadataText.includes(fragment)) {
        issues.push(`${node.id} 存在内部占位式元数据：${fragment}`);
      }
    }
    const labels = node.action.choices?.map(choice => choice.label) ?? [];
    for (const label of labels) {
      if (bannedChoiceLabels.some(banned => label.includes(banned))) {
        issues.push(`${node.id} 使用了空泛选项：${label}`);
      }
    }
  }

  if (CORE_CONTENT_NODES.length < 30) {
    issues.push(`核心内容节点不足 30 个，当前 ${CORE_CONTENT_NODES.length} 个`);
  }

  return {
    flow_version: COMMERCIAL_FLOW_VERSION,
    node_count: CORE_CONTENT_NODES.length,
    critical_node_count: criticalNodes.length,
    transfer_investigation_steps: TRANSFER_INVESTIGATION_STEPS.length,
    approved_for_commercial_content_review: issues.length === 0,
    issues,
  };
}
