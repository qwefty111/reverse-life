import type { Question, Level } from './types';

/**
 * 感官锚点问题库。
 * 设计原则（PRD 6.2.1）：用具体感官细节触发记忆，不用抽象提问。
 * 分三层难度递进：L1 破冰（具象/感官）→ L2 关系（情感）→ L3 岔路（决策/遗憾）。
 */
export const ALL_QUESTIONS: Question[] = [
  // ── L1 破冰层：感官与具象记忆，低门槛 ──
  { id: 'l1-01', level: 'L1', text: '你 10 岁那年的暑假，下午最常闻到的味道是什么？' },
  { id: 'l1-02', level: 'L1', text: '拿到第一份工资（或零花钱）时，你买的第一样东西是什么？多少钱？' },
  { id: 'l1-03', level: 'L1', text: '你小时候房间里，贴过的最有印象的一张海报或贴纸是什么？' },
  { id: 'l1-04', level: 'L1', text: '你 18 岁前最常听的一首歌，现在听到会想起谁？' },
  { id: 'l1-05', level: 'L1', text: '你上学的路上，有一家你总会停下来买点什么的小店吗？' },
  { id: 'l1-06', level: 'L1', text: '你小时候最怕的一样东西是什么？现在还怕吗？' },
  { id: 'l1-07', level: 'L1', text: '你印象最深的一次生日，是几岁？发生了什么？' },
  { id: 'l1-08', level: 'L1', text: '你中学时最常去的那家面馆或奶茶店，叫什么？' },
  { id: 'l1-09', level: 'L1', text: '你第一次独自出远门，是去哪里？那年你多大？' },
  { id: 'l1-10', level: 'L1', text: '你小学最好的朋友叫什么名字？你们怎么认识的？' },
  { id: 'l1-11', level: 'L1', text: '你家里现在还在用的、最老的一件东西是什么？' },
  { id: 'l1-12', level: 'L1', text: '你小时候最喜欢吃的一样东西，现在还喜欢吗？' },

  // ── L2 关系层：情感与人际，中等敞开度 ──
  { id: 'l2-01', level: 'L2', text: '你第一次为一个人失眠，是几岁？因为什么？' },
  { id: 'l2-02', level: 'L2', text: '你最近一次哭，是因为什么？' },
  { id: 'l2-03', level: 'L2', text: '你人生中说得最重的一句"对不起"，是对谁说的？' },
  { id: 'l2-04', level: 'L2', text: '有没有一段关系，结束的方式让你至今没想明白？' },
  { id: 'l2-05', level: 'L2', text: '你有没有一个朋友，几年不联系但你知道他/她一直在？' },
  { id: 'l2-06', level: 'L2', text: '你第一次觉得"被理解"，是在什么时候？' },
  { id: 'l2-07', level: 'L2', text: '你有没有一句没说出口的话，藏了很多年？' },
  { id: 'l2-08', level: 'L2', text: '你最后一次和你爸/你妈吵架，是因为什么？' },
  { id: 'l2-09', level: 'L2', text: '有没有一个人，你以为自己放下了，但偶尔还会梦到？' },
  { id: 'l2-10', level: 'L2', text: '你人生中第一次心碎，对方是谁？' },
  { id: 'l2-11', level: 'L2', text: '有没有一个老师，对你说过的某句话你记了一辈子？' },
  { id: 'l2-12', level: 'L2', text: '你有没有一个一直想感谢、但没机会说出口的人？' },

  // ── L3 岔路层：关键决策与遗憾，深度敞开 ──
  { id: 'l3-01', level: 'L3', text: '你人生中最后悔的一个决定是什么？如果重来你会怎么选？' },
  { id: 'l3-02', level: 'L3', text: '如果可以回到某一个时间点改变一件事，你会选哪一年？' },
  { id: 'l3-03', level: 'L3', text: '你有没有一次"没去"的经历，事后想起来很庆幸或很后悔？' },
  { id: 'l3-04', level: 'L3', text: '你做过最勇敢的一次选择是什么？结果如何？' },
  { id: 'l3-05', level: 'L3', text: '你有没有一个一直没实现的梦想？是什么拦住了你？' },
  { id: 'l3-06', level: 'L3', text: '你离开或没有离开一座城市的原因，现在回头看还成立吗？' },
  { id: 'l3-07', level: 'L3', text: '你有没有一段时间的努力，现在回想起来是白费的？' },
  { id: 'l3-08', level: 'L3', text: '你人生中哪一次"妥协"，你至今无法原谅自己？' },
  { id: 'l3-09', level: 'L3', text: '有没有一个你曾经放弃的人，你偶尔会想"如果当初没放弃"？' },
  { id: 'l3-10', level: 'L3', text: '如果现在的你能给 10 年前的自己一句话，你会说什么？' },
  { id: 'l3-11', level: 'L3', text: '你有没有一个"等以后再说"的事，后来就真的没机会了？' },
  { id: 'l3-12', level: 'L3', text: '你人生中哪一刻，让你觉得自己真正长大了？' },
];

export const L1_COUNT = ALL_QUESTIONS.filter(q => q.level === 'L1').length;
export const L2_COUNT = ALL_QUESTIONS.filter(q => q.level === 'L2').length;
export const L3_COUNT = ALL_QUESTIONS.filter(q => q.level === 'L3').length;

export function pickByLevel(level: Level): Question[] {
  return ALL_QUESTIONS.filter(q => q.level === level);
}

/**
 * 默认采集序列：L1 → L2 → L3 各取若干，递进。
 * 用户从轻松的感官问题开始，逐步进入深度反思。
 */
export function pickSequence(): Question[] {
  return [
    ...pickByLevel('L1').slice(0, 3),
    ...pickByLevel('L2').slice(0, 3),
    ...pickByLevel('L3').slice(0, 3),
  ];
}
