import type { GameState, NarrativeAction } from './types';

/**
 * 开场剧本（spec 第六章）。
 * 这些是固定文案，不走 LLM——保证体验一致性和首次进入的确定性。
 * LLM 只在玩家回答后接管，用于动态追问和叙事推进。
 */

export const OPENING_SCENES: Record<string, NarrativeAction> = {
  awakening: {
    scene_text: `你醒来的时候，列车正在穿过一段很长的隧道。

车厢里很安静。

窗外没有风景，玻璃上只映出你的脸。

你知道这是一列正在行驶的火车，也知道自己应该坐在这里。

但那些已经生活过的年份，像被拆散的站点，无法连成一条完整的路线。

你摸到口袋里有一张车票。

出发地已经模糊。

终点的位置是一片空白。

乘客姓名一栏，还没有填写。

广播在这时响起：

"请尚未确认身份的乘客，补全车票信息。"

这趟旅程中，应该怎么称呼你？`,
    next_action: 'ask',
    input_hint: '想叫什么都可以，也可以用一个化名',
    feedback_type: 'scene_response',
  },

  nickname_set: {
    scene_text: `你写下了自己的名字。

笔尖离开纸面的一刻，列车驶出了隧道。

这个名字没有让所有事情重新出现。

但至少从现在开始，这趟列车上有了一个可以被呼唤的人。

一名列车员沿着过道走来。他看了一眼车票。

"姓名有了，走过的年数还没有。"

"你今年多大？"`,
    next_action: 'ask',
    input_hint: '一个数字就好',
    feedback_type: 'person_appears',
  },

  age_set: {
    scene_text: `列车员在车票上写下一个数字，点了点头，走开了。

列车继续向前。窗外出现了一座城市。

楼房、道路和远处的灯，看起来有些熟悉。

"现在的你，主要生活在哪里？"`,
    next_action: 'ask',
    input_hint: '城市名',
    feedback_type: 'new_station',
  },

  city_set: {
    scene_text: `窗外那座城市的轮廓渐渐清晰，又慢慢退到身后。

你已经在那里生活多久？

手机屏幕忽然亮起。

日期显示今天。

日历里留着一段你原本应该完成的安排。

"如果没有坐上这趟车，现在的你最可能正在做什么？"`,
    next_action: 'offer_choices',
    choices: [
      { id: 'work', label: '上班' },
      { id: 'business', label: '处理自己的生意或项目' },
      { id: 'study', label: '上课或学习' },
      { id: 'family', label: '照顾家人' },
      { id: 'jobhunt', label: '求职或转行' },
      { id: 'rest', label: '休息' },
      { id: 'none', label: '没有固定安排' },
      { id: 'other', label: '其他' },
    ],
    feedback_type: 'scene_response',
  },

  // 当日活动追问
  who_notices: {
    scene_text: `车厢里安静下来。

列车员不知什么时候回来了，坐在对面。

"如果你今天一直没有出现，谁会最先注意到？"`,
    next_action: 'ask',
    input_hint: '一个人的称呼，比如"我妈""我同事小王"',
    feedback_type: 'person_appears',
  },

  why_they_look: {
    scene_text: `"他为什么会找你？"

列车员的语气很平。

"是因为工作？是因为约定？还是因为……他平时就在意你？"`,
    next_action: 'ask',
    input_hint: '简单说几句',
    feedback_type: 'scene_response',
  },

  // 行李场景
  luggage: {
    scene_text: `行李架上出现了第一个箱子。

标签上写着：

"现在必须承担的事情。"

箱子打开以后，里面没有衣服。

只有几张写着不同词语的行李牌。

"现在的你，主要背负着什么？"

（最多选三项）`,
    next_action: 'offer_choices',
    choices: [
      { id: 'work', label: '工作责任' },
      { id: 'family', label: '家庭责任' },
      { id: 'money', label: '经济压力' },
      { id: 'relation', label: '一段关系' },
      { id: 'future', label: '对未来的不确定' },
      { id: 'health', label: '健康问题' },
      { id: 'goal', label: '未完成目标' },
      { id: 'ability', label: '对能力的怀疑' },
      { id: 'other', label: '其他' },
    ],
    feedback_type: 'memory_card',
    unlock: { type: 'memory_card', data: { card_type: 'luggage', title: '现在必须承担的事情' } },
  },

  // 重要的人
  important_person: {
    scene_text: `对面的座位是空的。

桌面上却放着一个纸杯。

似乎不久前有人坐在那里。

"最近一年里，对你最重要的人是谁？"`,
    next_action: 'ask',
    input_hint: '一个称呼或名字',
    feedback_type: 'person_appears',
  },

  person_relation: {
    scene_text: `"你们现在还经常联系吗？"

"他主要给你的是——陪伴、支持、意见，还是压力？"`,
    next_action: 'ask',
    input_hint: '简单描述',
    feedback_type: 'scene_response',
  },

  // 第一阶段结束：展示线路 + 让玩家选探索方向
  stage1_end: {
    scene_text: `列车驶过一片开阔地。

广播再次响起：

"本次列车即将进入'来时的路线'区段。请乘客选择优先探索的方向。"

线路图在车厢顶部亮起，隐约可见几个节点：

成长地 → 学习阶段 → 过去的方向 → 一次转弯 → 现在的城市 → 现在的生活

"你想先看看，现在的工作是如何形成的吗？

还是——为什么来到现在的城市？

或者，最近一次重大改变？

又或者，对你影响最大的人？

当然，你也可以直接告诉我：你最想改变的一件事是什么。"`,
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
};

/**
 * 状态转移：根据当前状态 + 用户输入，决定下一状态。
 * 这是确定性状态机，LLM 只负责生成具体叙事。
 */
export function nextGameState(
  current: GameState,
  userChoice?: string,
  sessionInfo?: { nickname?: string | null; age?: number | null; city?: string | null }
): GameState | null {
  switch (current) {
    case 'awakening':
      return 'current_carriage'; // 收到 nickname
    case 'current_carriage':
      // current_carriage 是一个长阶段，内部通过 scene 序号推进
      // 这里返回 null 表示"仍在该阶段，由对话引擎决定下一步"
      return null;
    case 'past_route':
      return null;
    case 'chapter_review':
      return userChoice === 'confirm' ? 'transfer_select' : null;
    case 'transfer_select':
      return userChoice ? 'transfer_invest' : null;
    case 'transfer_invest':
      return userChoice === 'confirm_transfer' ? 'parallel_life' : null;
    case 'parallel_life':
      return null;
    default:
      return null;
  }
}

/**
 * 根据游戏状态返回开场场景的 key。
 */
export function getOpeningSceneKey(state: GameState, step: number): string {
  const seq: Record<string, string[]> = {
    awakening: ['awakening'],
    current_carriage: [
      'nickname_set', 'age_set', 'city_set', 'who_notices',
      'why_they_look', 'luggage', 'important_person', 'person_relation', 'stage1_end',
    ],
  };
  const arr = seq[state] ?? [];
  return arr[step] ?? arr[arr.length - 1] ?? 'awakening';
}
