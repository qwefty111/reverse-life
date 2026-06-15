'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  TRANSFER_INVESTIGATION_STEPS,
  normalizeChapterSupplement,
  normalizeTransferInvestigationAnswer,
  parseChapterEditInstruction,
  parseChapterReorderInstruction,
  parseChapterSealInstruction,
} from '@/lib/game/content';

interface Choice { id: string; label: string }
interface Message {
  role: 'user' | 'narrator' | 'system';
  content: string;
  choices?: Choice[];
  inputHint?: string;
  feedbackType?: string;
  streaming?: boolean;
}

interface SessionInfo {
  id: string;
  nickname: string | null;
  game_state: string;
  transfer_count: number;
  interaction_count: number;
}

interface ChapterDraft {
  id: number;
  title: string;
  start_age?: number | null;
  end_age?: number | null;
  confirmed?: number | boolean | null;
  ord?: number | null;
}

interface PendingTransferDraft {
  nodeId: number;
  answers: string[];
}

function formatChapterDraft(stages: ChapterDraft[]): string {
  return stages.map((s, i) =>
    `${i + 1}. ${s.confirmed ? '✓ ' : ''}${s.title}${s.start_age ? `（${s.start_age}-${s.end_age ?? '?'}岁）` : ''}`
  ).join('\n');
}

const CHAPTER_REVIEW_CHOICES: Choice[] = [
  { id: 'tool_generate_transfer', label: '确认这版路线，识别换乘站' },
  { id: 'chapter_more_context', label: '还有一章需要补充' },
  { id: 'chapter_edit_title', label: '改一章标题' },
  { id: 'chapter_reorder', label: '调整章节顺序' },
  { id: 'chapter_seal', label: '暂时封存一章' },
];

const PENDING_TRANSFER_STORAGE_PREFIX = 'huicheng_pending_transfer';

function pendingTransferStorageKey(sessionId: string): string {
  return `${PENDING_TRANSFER_STORAGE_PREFIX}:${sessionId}`;
}

function normalizePendingTransferDraft(value: unknown): PendingTransferDraft | null {
  if (!value || typeof value !== 'object') return null;
  const draft = value as { nodeId?: unknown; answers?: unknown };
  if (!Number.isInteger(draft.nodeId) || Number(draft.nodeId) <= 0) return null;
  if (!Array.isArray(draft.answers)) return null;
  if (draft.answers.length >= TRANSFER_INVESTIGATION_STEPS.length) return null;
  const answers = draft.answers.map(answer => typeof answer === 'string' ? answer.trim() : '');
  if (answers.some(answer => answer.length === 0)) return null;
  return { nodeId: Number(draft.nodeId), answers };
}

function readPendingTransferDraft(sessionId: string): PendingTransferDraft | null {
  const key = pendingTransferStorageKey(sessionId);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const draft = normalizePendingTransferDraft(JSON.parse(raw));
    if (!draft) localStorage.removeItem(key);
    return draft;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function savePendingTransferDraft(sessionId: string, draft: PendingTransferDraft): void {
  localStorage.setItem(pendingTransferStorageKey(sessionId), JSON.stringify({
    ...draft,
    saved_at: new Date().toISOString(),
  }));
}

function clearPendingTransferDraft(sessionId?: string | null): void {
  if (!sessionId) return;
  localStorage.removeItem(pendingTransferStorageKey(sessionId));
}

function buildPendingTransferResumeMessage(draft: PendingTransferDraft): Message | null {
  const next = TRANSFER_INVESTIGATION_STEPS[draft.answers.length];
  if (!next) return null;
  const progress = draft.answers.length > 0
    ? `前面 ${draft.answers.length} 项已经记在调查表上。`
    : '调查表还没有写下第一项。';
  return {
    role: 'narrator',
    content: `列车员把未完成的换乘调查表重新摊开。\n\n${progress}\n\n${next.intro}\n\n${next.title}\n\n${next.hint}`,
    inputHint: '简单说几句即可，也可以说"暂时不回答"',
    feedbackType: 'route_change',
  };
}

function hasTransferChoices(message?: Message): boolean {
  return Boolean(message?.choices?.some(choice => choice.id.startsWith('transfer_')));
}

function moveChapterDraft(
  chapters: ChapterDraft[],
  fromIndex: number,
  targetIndex: number,
  placement: 'before' | 'after',
): ChapterDraft[] {
  const moving = chapters[fromIndex - 1];
  const target = chapters[targetIndex - 1];
  if (!moving || !target || moving.id === target.id) return chapters;

  const remaining = chapters.filter(chapter => chapter.id !== moving.id);
  const targetPosition = remaining.findIndex(chapter => chapter.id === target.id);
  const insertAt = placement === 'after' ? targetPosition + 1 : targetPosition;
  const next = [...remaining];
  next.splice(insertAt, 0, moving);
  return next.map((chapter, index) => ({ ...chapter, ord: index, confirmed: 0 }));
}

export default function GamePage() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'ticket' | 'map' | 'memories' | 'people' | 'inferences'>('ticket');
  const [drawerData, setDrawerData] = useState<any>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingStatus, setStreamingStatus] = useState('');
  const [toolBusy, setToolBusy] = useState<string | null>(null);
  const [toolMsg, setToolMsg] = useState<string | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<PendingTransferDraft | null>(null);
  const [pendingChapterSupplement, setPendingChapterSupplement] = useState(false);
  const [pendingChapterEdit, setPendingChapterEdit] = useState(false);
  const [pendingChapterReorder, setPendingChapterReorder] = useState(false);
  const [pendingChapterSeal, setPendingChapterSeal] = useState(false);
  const [latestChapters, setLatestChapters] = useState<ChapterDraft[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const generateChapters = useCallback(async (supplement?: string) => {
    if (!session || toolBusy) return;
    setToolBusy('chapters'); setToolMsg(supplement
      ? '列车员正在把补充的那一页夹回章节草稿...'
      : '列车员正在把散落的站名排成章节草稿...');
    try {
      const r = await fetch(`/api/game/sessions/${session.id}/chapters`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true, ...(supplement ? { supplement } : {}) }),
      });
      const d = await r.json();
      if (r.ok && d.stages) {
        setLatestChapters(d.stages);
        setToolMsg(supplement ? `已把补充页并入 ${d.stages.length} 个章节` : `已生成 ${d.stages.length} 个章节`);
        const chapterText = formatChapterDraft(d.stages);
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员递给你一张纸。\n\n"${supplement ? '我把你刚补充的那一页也夹进去了。' : '这是根据你说的那些，整理出来的人生章节。'}"\n\n${chapterText}\n\n你看看，哪一章最不像你？哪一章虽然很短，但很重要？`,
          choices: CHAPTER_REVIEW_CHOICES,
          feedbackType: 'scene_response',
        }]);
      } else {
        setToolMsg(d.error ? `章节草稿暂时没能排好：${d.error}` : '章节草稿暂时没能排好，等车厢信号恢复后再试。');
      }
    } catch (e: any) { setToolMsg(`车厢信号短暂中断：${e.message}`); }
    setToolBusy(null);
  }, [session, toolBusy]);

  const generateTransferNodes = useCallback(async () => {
    if (!session || toolBusy) return;
    setToolBusy('transfer'); setToolMsg('信号员正在核对可能改签的站台...');
    try {
      const r = await fetch(`/api/game/sessions/${session.id}/transfer?action=generate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const d = await r.json();
      if (r.ok && d.candidates) {
        if (d.candidates.length === 0) {
          setToolMsg('现在的线路信息还不够，列车会再开一段；多经过几站后再识别。');
        } else {
          setToolMsg(`识别到 ${d.candidates.length} 个换乘站`);
          const message = d.message ?? {};
          setMessages(prev => [...prev, {
            role: 'narrator',
            content: message.scene_text ?? message.content ?? '广播响起：换乘站已经亮起。',
            choices: Array.isArray(message.choices) ? message.choices : d.candidates.map((c: any) => ({
              id: `transfer_${c.node_id}`,
              label: `换乘：${c.event_title ?? c.original_choice}`,
            })),
            inputHint: message.input_hint,
            feedbackType: message.feedback_type ?? 'route_change',
          }]);
        }
      } else {
        setToolMsg(d.error ? `换乘站暂时没有亮起：${d.error}` : '换乘站暂时没有亮起，等站台信号恢复后再试。');
      }
    } catch (e: any) { setToolMsg(`站台信号短暂中断：${e.message}`); }
    setToolBusy(null);
  }, [session, toolBusy]);

  const confirmChapterRoute = useCallback(async () => {
    if (!session || latestChapters.length === 0) return;
    setToolMsg('列车员正在给这版章节路线盖确认章...');
    const r = await fetch(`/api/game/sessions/${session.id}/chapters`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm_all: true }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error ?? '确认章暂时没有落下');
    if (d.stages) setLatestChapters(d.stages);
  }, [session, latestChapters.length]);

  // 自动滚到底
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText]);

  // 恢复会话（从 localStorage）
  useEffect(() => {
    const saved = localStorage.getItem('huicheng_session');
    if (saved) {
      try {
        const s = JSON.parse(saved);
        restoreSavedGame(s.id).catch(() => startNewGame());
        return;
      } catch {}
    }
    // 没有存档 → 创建
    startNewGame();
  // Restore exactly once; later session changes must not restart the journey.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function restoreSavedGame(sessionId: string) {
    const sr = await fetch(`/api/game/sessions?id=${encodeURIComponent(sessionId)}`);
    if (!sr.ok) {
      localStorage.removeItem('huicheng_session');
      throw new Error('存档不存在');
    }
    const sd = await sr.json();
    const restoredSession = {
      id: sd.session.id,
      nickname: sd.session.nickname,
      game_state: sd.session.game_state,
      transfer_count: sd.session.transfer_count,
      interaction_count: sd.session.interaction_count,
    };
    setSession(restoredSession);
    localStorage.setItem('huicheng_session', JSON.stringify(restoredSession));

    const storyResponse = await fetch(`/api/game/sessions/${sessionId}/story`);
    const story = await storyResponse.json();
    const restoredMessages: Message[] = (story.messages ?? []).map((m: any) => ({
      role: m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'narrator',
      content: m.content,
      choices: Array.isArray(m.choices) ? m.choices : undefined,
      inputHint: m.input_hint,
      feedbackType: m.feedback_type,
    }));
    const activeStoryMessage = [...restoredMessages].reverse().find(message => message.role !== 'user');
    const transferDraft = sd.session.game_state === 'chapter_review' ? readPendingTransferDraft(sessionId) : null;
    const shouldRestoreChapterCard = sd.session.game_state === 'chapter_review'
      && !hasTransferChoices(activeStoryMessage)
      && !transferDraft;

    if (sd.session.game_state === 'chapter_review') {
      const mapResponse = await fetch(`/api/game/sessions/${sessionId}/life-map`);
      const map = await mapResponse.json().catch(() => ({}));
      const stages = Array.isArray(map.stages) ? map.stages : [];
      if (stages.length > 0) {
        setLatestChapters(stages);
        if (shouldRestoreChapterCard) restoredMessages.push({
          role: 'narrator',
          content: `列车员把上次整理好的章节卡重新摊开。\n\n${formatChapterDraft(stages)}\n\n你可以继续校准，也可以确认这版路线，进入换乘站识别。`,
          choices: CHAPTER_REVIEW_CHOICES,
          feedbackType: 'route_change',
        });
      }
    }

    if (sd.session.game_state === 'chapter_review') {
      const resumeMessage = transferDraft ? buildPendingTransferResumeMessage(transferDraft) : null;
      if (transferDraft && resumeMessage) {
        setPendingTransfer(transferDraft);
        restoredMessages.push(resumeMessage);
      } else {
        setPendingTransfer(null);
      }
    } else {
      clearPendingTransferDraft(sessionId);
      setPendingTransfer(null);
    }

    if (restoredMessages.length > 0) setMessages(restoredMessages);
  }

  async function startNewGame() {
    clearPendingTransferDraft(session?.id);
    setPendingTransfer(null);
    setPendingChapterSupplement(false);
    setPendingChapterEdit(false);
    setPendingChapterReorder(false);
    setPendingChapterSeal(false);
    setLatestChapters([]);
    setBusy(true);
    try {
      const r = await fetch('/api/game/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const d = await r.json();
      if (d.session) {
        setSession({
          id: d.session.id,
          nickname: d.session.nickname,
          game_state: d.session.game_state,
          transfer_count: d.session.transfer_count,
          interaction_count: d.session.interaction_count,
        });
        localStorage.setItem('huicheng_session', JSON.stringify(d.session));
        if (d.opening) {
          setMessages([{
            role: 'narrator',
            content: d.opening.scene_text,
            inputHint: d.opening.input_hint,
            choices: d.opening.choices,
            feedbackType: d.opening.feedback_type,
          }]);
        }
      }
    } catch (e: any) {
      setMessages([{
        role: 'system',
        content: `车灯短暂暗了一下。\n\n${e.message}\n\n这趟旅程还没能发车。你可以刷新页面，或等信号恢复后再试。`,
      }]);
    }
    setBusy(false);
  }

  // 发送消息（SSE 流式接收）
  const sendMessage = useCallback(async (content: string, choiceId?: string) => {
    if (!session || busy) return;
    if (!content.trim() && !choiceId) return;

    if (choiceId === 'chapter_more_context') {
      setPendingChapterSupplement(true);
      setPendingChapterEdit(false);
      setPendingChapterReorder(false);
      setPendingChapterSeal(false);
      setMessages(prev => [...prev,
        { role: 'user', content: '[还有一章需要补充]' },
        {
          role: 'narrator',
          content: '列车员把章节卡推近了一点。\n\n"别急着确认。你可以补一段被漏掉的经历，也可以说暂时不补充。"\n\n哪一段应该被放回这份章节草稿里？',
          inputHint: '写一段经历、人物或年份；也可以说“暂时不补充”',
          feedbackType: 'route_change',
        },
      ]);
      setInput('');
      return;
    }

    if (choiceId === 'chapter_edit_title') {
      setPendingChapterSupplement(false);
      setPendingChapterReorder(false);
      setPendingChapterSeal(false);
      if (latestChapters.length === 0) {
        setMessages(prev => [...prev,
          { role: 'user', content: '[改一章标题]' },
          {
            role: 'narrator',
            content: '列车员翻了翻桌面。\n\n"章节卡还没有真正落在桌上。先整理一次章节草稿，再改签会更准确。"',
            choices: [{ id: 'tool_generate_chapters', label: '整理人生章节草稿' }],
            feedbackType: 'scene_response',
          },
        ]);
        return;
      }

      setPendingChapterEdit(true);
      setMessages(prev => [...prev,
        { role: 'user', content: '[改一章标题]' },
        {
          role: 'narrator',
          content: `列车员把章节卡摊开。\n\n${formatChapterDraft(latestChapters)}\n\n你想改哪一章？可以这样写：第2章改成在工厂和下班自学之间摇摆。`,
          inputHint: '例如：第2章改成在工厂和下班自学之间摇摆',
          feedbackType: 'scene_response',
        },
      ]);
      setInput('');
      return;
    }

    if (choiceId === 'chapter_reorder') {
      setPendingChapterSupplement(false);
      setPendingChapterEdit(false);
      setPendingChapterSeal(false);
      if (latestChapters.length === 0) {
        setMessages(prev => [...prev,
          { role: 'user', content: '[调整章节顺序]' },
          {
            role: 'narrator',
            content: '列车员看了看空桌面。\n\n"先让章节卡落在桌上，再调整它们的顺序。"',
            choices: [{ id: 'tool_generate_chapters', label: '整理人生章节草稿' }],
            feedbackType: 'scene_response',
          },
        ]);
        return;
      }

      setPendingChapterReorder(true);
      setMessages(prev => [...prev,
        { role: 'user', content: '[调整章节顺序]' },
        {
          role: 'narrator',
          content: `列车员把章节卡排成一列。\n\n${formatChapterDraft(latestChapters)}\n\n哪一张卡的位置不对？可以这样写：第2章移到第4章前面。`,
          inputHint: '例如：第2章移到第4章前面',
          feedbackType: 'scene_response',
        },
      ]);
      setInput('');
      return;
    }

    if (choiceId === 'chapter_seal') {
      setPendingChapterSupplement(false);
      setPendingChapterEdit(false);
      setPendingChapterReorder(false);
      if (latestChapters.length === 0) {
        setMessages(prev => [...prev,
          { role: 'user', content: '[暂时封存一章]' },
          {
            role: 'narrator',
            content: '列车员把暂存夹合上。\n\n"现在还没有章节卡。先整理一次草稿，再决定哪一章要暂时放到一边。"',
            choices: [{ id: 'tool_generate_chapters', label: '整理人生章节草稿' }],
            feedbackType: 'scene_response',
          },
        ]);
        return;
      }

      setPendingChapterSeal(true);
      setMessages(prev => [...prev,
        { role: 'user', content: '[暂时封存一章]' },
        {
          role: 'narrator',
          content: `列车员取出一个没有标签的暂存夹。\n\n${formatChapterDraft(latestChapters)}\n\n哪一章先不参与这次路线判断？可以这样写：封存第3章。`,
          inputHint: '例如：封存第3章',
          feedbackType: 'scene_response',
        },
      ]);
      setInput('');
      return;
    }

    if (pendingChapterEdit) {
      const parsed = parseChapterEditInstruction(content, latestChapters.length);
      setMessages(prev => [...prev, { role: 'user', content }]);
      setInput('');

      if (!parsed.ok || !parsed.chapterIndex || !parsed.title) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员停下笔。\n\n"${parsed.error ?? '我没看清要改哪一章。'}"\n\n可以照这个格式写：第2章改成在工厂和下班自学之间摇摆。`,
          inputHint: '例如：第2章改成在工厂和下班自学之间摇摆',
          feedbackType: 'scene_response',
        }]);
        return;
      }

      const target = latestChapters[parsed.chapterIndex - 1];
      setBusy(true);
      try {
        const r = await fetch(`/api/game/sessions/${session.id}/chapters`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage_id: target.id, title: parsed.title, confirmed: false }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? '章节卡暂时没有改成');

        const updated = latestChapters.map((chapter, index) =>
          index === parsed.chapterIndex! - 1 ? { ...chapter, title: parsed.title! } : chapter
        );
        setLatestChapters(updated);
        setPendingChapterEdit(false);
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员在第 ${parsed.chapterIndex} 章旁盖了一个很浅的改签章。\n\n${formatChapterDraft(updated)}\n\n这版更接近你了吗？`,
          choices: [
            { id: 'tool_generate_transfer', label: '确认这版路线，识别换乘站' },
            { id: 'chapter_edit_title', label: '继续改一章' },
            { id: 'chapter_more_context', label: '还有一章需要补充' },
            { id: 'chapter_reorder', label: '调整章节顺序' },
            { id: 'chapter_seal', label: '暂时封存一章' },
          ],
          feedbackType: 'route_change',
        }]);
      } catch (e: any) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `这张章节卡暂时没改成。\n\n${e.message}\n\n你可以换一种说法再试。`,
          inputHint: '例如：第2章改成在工厂和下班自学之间摇摆',
          feedbackType: 'scene_response',
        }]);
      }
      setBusy(false);
      return;
    }

    if (pendingChapterReorder) {
      const parsed = parseChapterReorderInstruction(content, latestChapters.length);
      setMessages(prev => [...prev, { role: 'user', content }]);
      setInput('');

      if (!parsed.ok || !parsed.fromIndex || !parsed.targetIndex || !parsed.placement) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员没有急着挪卡。\n\n"${parsed.error ?? '我没看清要怎么调序。'}"\n\n可以照这个格式写：第2章移到第4章前面。`,
          inputHint: '例如：第2章移到第4章前面',
          feedbackType: 'scene_response',
        }]);
        return;
      }

      const updated = moveChapterDraft(latestChapters, parsed.fromIndex, parsed.targetIndex, parsed.placement);
      setBusy(true);
      try {
        const r = await fetch(`/api/game/sessions/${session.id}/chapters`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order_ids: updated.map(chapter => chapter.id) }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? '章节卡暂时没有排动');

        const refreshed = d.stages ?? updated;
        setLatestChapters(refreshed);
        setPendingChapterReorder(false);
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员按新的顺序把章节卡重新排好。\n\n${formatChapterDraft(refreshed)}\n\n这一次，时间的重音更接近你了吗？`,
          choices: CHAPTER_REVIEW_CHOICES,
          feedbackType: 'route_change',
        }]);
      } catch (e: any) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `这些章节卡暂时没有排动。\n\n${e.message}\n\n你可以换一种说法再试。`,
          inputHint: '例如：第2章移到第4章前面',
          feedbackType: 'scene_response',
        }]);
      }
      setBusy(false);
      return;
    }

    if (pendingChapterSeal) {
      const parsed = parseChapterSealInstruction(content, latestChapters.length);
      setMessages(prev => [...prev, { role: 'user', content }]);
      setInput('');

      if (!parsed.ok || !parsed.chapterIndex) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员把暂存夹停在桌边。\n\n"${parsed.error ?? '我没看清要封存哪一章。'}"\n\n可以照这个格式写：封存第3章。`,
          inputHint: '例如：封存第3章',
          feedbackType: 'scene_response',
        }]);
        return;
      }

      const target = latestChapters[parsed.chapterIndex - 1];
      setBusy(true);
      try {
        const r = await fetch(`/api/game/sessions/${session.id}/chapters`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage_id: target.id, action: 'seal' }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? '章节卡暂时没有封存');

        const refreshed = d.stages ?? latestChapters.filter(chapter => chapter.id !== target.id);
        setLatestChapters(refreshed);
        setPendingChapterSeal(false);
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员没有把第 ${parsed.chapterIndex} 章撕掉，只是放进暂存夹。\n\n"这表示它暂时不参与路线判断，不表示它从你的人生里消失。"\n\n${formatChapterDraft(refreshed)}\n\n这版草稿还需要再校准吗？`,
          choices: CHAPTER_REVIEW_CHOICES,
          feedbackType: 'route_change',
        }]);
      } catch (e: any) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `这张章节卡暂时没有封存。\n\n${e.message}\n\n你可以换一种说法再试。`,
          inputHint: '例如：封存第3章',
          feedbackType: 'scene_response',
        }]);
      }
      setBusy(false);
      return;
    }

    if (pendingChapterSupplement) {
      const normalized = normalizeChapterSupplement(content);
      setPendingChapterSupplement(false);
      setMessages(prev => [...prev, { role: 'user', content: normalized.displayText }]);
      setInput('');

      if (normalized.skipped) {
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: '列车员点点头，把空白页暂时收回。\n\n"那就先按这版章节继续。后面如果想起什么，还可以再改签。"',
          choices: [
            { id: 'tool_generate_transfer', label: '确认这版路线，识别换乘站' },
            { id: 'chapter_more_context', label: '还是想补一章' },
            { id: 'chapter_edit_title', label: '改一章标题' },
            { id: 'chapter_reorder', label: '调整章节顺序' },
            { id: 'chapter_seal', label: '暂时封存一章' },
          ],
          feedbackType: 'scene_response',
        }]);
        return;
      }

      await generateChapters(normalized.storedText);
      return;
    }

    if (choiceId === 'tool_generate_chapters' || choiceId === 'tool_generate_transfer') {
      if (toolBusy) return;
      const label = choiceId === 'tool_generate_chapters' ? '整理人生章节草稿' : '确认路线并识别换乘站';
      setMessages(prev => [...prev, { role: 'user', content: `[${label}]` }]);
      setInput('');
      if (choiceId === 'tool_generate_chapters') {
        await generateChapters();
      } else {
        try {
          await confirmChapterRoute();
        } catch (e: any) {
          setMessages(prev => [...prev, {
            role: 'narrator',
            content: `列车员的确认章暂时没有落下。\n\n${e.message}\n\n你可以再看一眼章节草稿，或稍后重新确认。`,
            choices: CHAPTER_REVIEW_CHOICES,
            feedbackType: 'scene_response',
          }]);
          return;
        }
        await generateTransferNodes();
      }
      return;
    }

    if (pendingTransfer) {
      const step = TRANSFER_INVESTIGATION_STEPS[pendingTransfer.answers.length];
      const normalized = normalizeTransferInvestigationAnswer(step, content.trim() || `[选择了: ${choiceId}]`);
      const answers = [...pendingTransfer.answers, normalized.storedText];
      setMessages(prev => [...prev, { role: 'user', content: normalized.displayText }]);
      setInput('');

      if (answers.length < TRANSFER_INVESTIGATION_STEPS.length) {
        const next = TRANSFER_INVESTIGATION_STEPS[answers.length];
        const nextDraft = { ...pendingTransfer, answers };
        setPendingTransfer(nextDraft);
        savePendingTransferDraft(session.id, nextDraft);
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `${next.intro}\n\n${next.title}\n\n${next.hint}`,
          inputHint: '简单说几句即可，也可以说"暂时不回答"',
          feedbackType: 'route_change',
        }]);
        return;
      }

      setPendingTransfer(null);
      clearPendingTransferDraft(session.id);
      setBusy(true);
      try {
        const changeSummary = answers.map((a, i) => `${i + 1}. ${a}`).join('\n');
        const r = await fetch(`/api/game/sessions/${session.id}/transfer?action=execute`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ node_id: pendingTransfer.nodeId, change_variables: changeSummary }),
        });
        const d = await r.json();
        if (r.ok && d.scene) {
          setMessages(prev => [...prev, {
            role: 'narrator',
            content: d.scene.scene_text,
            choices: d.scene.choices,
            feedbackType: 'route_change',
          }]);
          const sr = await fetch(`/api/game/sessions?id=${session.id}`);
          const sd = await sr.json();
          if (sd.session) setSession({
            id: sd.session.id, nickname: sd.session.nickname,
            game_state: sd.session.game_state, transfer_count: sd.session.transfer_count,
            interaction_count: sd.session.interaction_count,
          });
        } else {
          setMessages(prev => [...prev, { role: 'narrator', content: `车门没有打开。\n\n${d.error ?? '换乘条件暂时没有通过'}\n\n你可以先回到原线路，再补几段关键经历。` }]);
        }
      } catch (e: any) {
        setMessages(prev => [...prev, { role: 'narrator', content: `站台广播短暂失真。\n\n${e.message}\n\n这次换乘没有写入，你可以稍后再试。` }]);
      }
      setBusy(false);
      return;
    }

    // 换乘选项拦截：choiceId 以 transfer_ 开头 → 调 transfer execute
    if (choiceId && choiceId.startsWith('transfer_')) {
      const nodeId = Number(choiceId.replace('transfer_', ''));
      const first = TRANSFER_INVESTIGATION_STEPS[0];
      const draft = { nodeId, answers: [] };
      setPendingTransfer(draft);
      savePendingTransferDraft(session.id, draft);
      setMessages(prev => [...prev,
        { role: 'user', content: '[选择换乘站]' },
        {
          role: 'narrator',
          content: `换乘前，列车员没有立刻放你上车。\n\n${first.intro}\n\n${first.title}\n\n${first.hint}`,
          inputHint: '简单说几句即可，也可以说"暂时不回答"',
          feedbackType: 'route_change',
        },
      ]);
      return;
    }

    setBusy(true);
    setInput('');

    // 立刻显示用户消息
    const userMsg: Message = { role: 'user', content: content || `[选择了: ${choiceId}]` };
    setMessages(prev => [...prev, userMsg]);

    // 添加一个空的 narrator 消息用于流式填充
    setMessages(prev => [...prev, { role: 'narrator', content: '', streaming: true }]);
    setStreamingText('');
    setStreamingStatus('列车员正在核对上一站的车票。');

    try {
      const r = await fetch(`/api/game/sessions/${session.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: content, choice_id: choiceId }),
      });

      if (!r.body) throw new Error('无响应流');

      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';
      let narrativeData: any = null;
      let unlockData: any = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // 解析 SSE data: 行
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const evt = JSON.parse(line.slice(6));
            if (evt.type === 'text_delta') {
              accumulatedText += evt.data;
              setStreamingText(accumulatedText);
              if (accumulatedText.trim()) setStreamingStatus('');
            } else if (evt.type === 'narrative') {
              narrativeData = evt.data;
            } else if (evt.type === 'unlock') {
              unlockData = evt.data;
            } else if (evt.type === 'status') {
              const statusText = typeof evt.data?.message === 'string' ? evt.data.message : '';
              if (statusText) setStreamingStatus(statusText);
            } else if (evt.type === 'error') {
              accumulatedText += `\n\n（车厢广播短暂失真：${evt.data.message}）`;
              setStreamingText(accumulatedText);
              setStreamingStatus('');
            }
          } catch {}
        }
      }

      // 完成流式，把临时消息替换为完整消息
      setMessages(prev => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && last.streaming) {
          copy[copy.length - 1] = {
            role: 'narrator',
            content: accumulatedText,
            choices: narrativeData?.choices,
            inputHint: narrativeData?.input_hint,
            feedbackType: narrativeData?.feedback_type,
          };
        }
        return copy;
      });
      setStreamingText('');
      setStreamingStatus('');

      // 刷新会话信息
      const sr = await fetch(`/api/game/sessions?id=${session.id}`);
      const sd = await sr.json();
      if (sd.session) {
        setSession({
          id: sd.session.id,
          nickname: sd.session.nickname,
          game_state: sd.session.game_state,
          transfer_count: sd.session.transfer_count,
          interaction_count: sd.session.interaction_count,
        });
      }
    } catch (e: any) {
      setMessages(prev => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && last.streaming) {
          copy[copy.length - 1] = { role: 'narrator', content: `（车厢广播短暂失真：${e.message}）` };
        }
        return copy;
      });
      setStreamingStatus('');
    }
    setBusy(false);
  }, [
    session,
    busy,
    pendingTransfer,
    pendingChapterSupplement,
    pendingChapterEdit,
    pendingChapterReorder,
    pendingChapterSeal,
    latestChapters,
    toolBusy,
    generateChapters,
    generateTransferNodes,
    confirmChapterRoute,
  ]);

  async function openDrawer(tab: typeof drawerTab) {
    if (!session) return;
    setDrawerTab(tab);
    setDrawerOpen(true);
    setDrawerData(null);
    try {
      const r = await fetch(`/api/game/sessions/${session.id}/${tab}`);
      setDrawerData(await r.json());
    } catch {
      setDrawerData({ error: '车票这一页暂时没有翻开，等车厢信号恢复后再试。' });
    }
  }

  async function deleteAll() {
    if (!session) return;
    if (!confirm('确定删除全部个人数据？此操作不可恢复。')) return;
    await fetch(`/api/game/sessions?id=${session.id}`, { method: 'DELETE' });
    clearPendingTransferDraft(session.id);
    localStorage.removeItem('huicheng_session');
    setSession(null);
    setMessages([]);
    startNewGame();
  }

  async function markInferenceWrong(id: number) {
    await fetch(`/api/inferences/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_confirmed: -1, opposing_evidence: '用户标记为不准确' }),
    });
    if (session) {
      const r = await fetch(`/api/game/sessions/${session.id}/inferences`);
      setDrawerData(await r.json());
    }
  }

  // ── 未初始化时显示加载 ──
  if (!session) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-950 text-gray-300">
        <p>列车正在进站...</p>
      </main>
    );
  }

  const lastMsg = messages[messages.length - 1];
  const showChoices = lastMsg?.role === 'narrator' && lastMsg.choices && !busy;
  const showInput = lastMsg?.role === 'narrator' && !lastMsg.choices && !busy;

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 flex flex-col">
      {/* 顶部状态栏 */}
      <header className="border-b border-gray-800 px-4 py-3 flex items-center justify-between bg-gray-900/50 backdrop-blur sticky top-0 z-10">
        <div className="flex items-center gap-4">
          <h1 className="font-serif text-xl tracking-wider">回程</h1>
          <div className="text-xs text-gray-500 hidden sm:flex gap-3">
            <span>线路：{session.transfer_count > 0 ? `平行线 #${session.transfer_count}` : '主线'}</span>
            <span>互动：{session.interaction_count}</span>
          </div>
        </div>
        <button
          onClick={() => setDrawerOpen(!drawerOpen)}
          className="text-xs px-3 py-1.5 border border-gray-700 rounded hover:bg-gray-800"
        >
          ☰ 车票
        </button>
      </header>

      {/* 叙事区 */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 max-w-2xl mx-auto w-full">
        <div className="space-y-6">
          {messages.map((m, i) => {
            const isStreaming = m.streaming && i === messages.length - 1;
            const text = isStreaming ? streamingText : m.content;
            if (m.role === 'user') {
              return (
                <div key={i} className="flex justify-end">
                  <div className="bg-gray-800 rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[80%] text-sm">
                    {m.content}
                  </div>
                </div>
              );
            }
            if (m.role === 'system') {
              return (
                <div key={i} className="text-center text-xs text-red-400">{m.content}</div>
              );
            }
            return (
              <div key={i} className="font-serif leading-relaxed whitespace-pre-wrap text-gray-200 text-[15px]">
                {isStreaming && !text && streamingStatus ? (
                  <span className="text-gray-500">{streamingStatus}</span>
                ) : text}
                {isStreaming && <span className="animate-pulse">▊</span>}
                {m.feedbackType === 'memory_card' && !isStreaming && (
                  <div className="mt-3 text-xs text-amber-400/70 border-l-2 border-amber-400/30 pl-3">
                    ✦ 解锁了一张记忆卡
                  </div>
                )}
                {m.feedbackType === 'person_appears' && !isStreaming && (
                  <div className="mt-3 text-xs text-blue-400/70 border-l-2 border-blue-400/30 pl-3">
                    ♦ 一个人物出现了
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 底部交互区 */}
      <div className="border-t border-gray-800 bg-gray-900/50 backdrop-blur px-4 py-4 max-w-2xl mx-auto w-full">
        {showChoices && lastMsg.choices && (
          <div className="space-y-2">
            {lastMsg.choices.map(c => (
              <button
                key={c.id}
                onClick={() => sendMessage('', c.id)}
                disabled={busy}
                className="block w-full text-left px-4 py-2.5 border border-gray-700 rounded-lg hover:bg-gray-800 hover:border-gray-600 transition text-sm"
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        {showInput && (
          <div className="flex gap-2">
            <input
              className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-gray-500"
              placeholder={lastMsg.inputHint || '把这一段写给列车员'}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendMessage(input)}
              disabled={busy}
              autoFocus
            />
            <button
              onClick={() => sendMessage(input)}
              disabled={busy || !input.trim()}
              className="px-5 py-2.5 bg-gray-100 text-gray-900 rounded-lg text-sm disabled:opacity-30"
            >
              发送
            </button>
          </div>
        )}
        {busy && (
          <div className="text-center text-xs text-gray-500 py-2">列车员正在思考...</div>
        )}
      </div>

      {/* 侧边抽屉 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-20 flex justify-end">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-full max-w-sm bg-gray-900 border-l border-gray-800 overflow-y-auto">
            <div className="p-4 border-b border-gray-800 flex items-center justify-between">
              <h2 className="font-bold">我的车票</h2>
              <button onClick={() => setDrawerOpen(false)} className="text-gray-500 hover:text-gray-300">✕</button>
            </div>
            <nav className="flex border-b border-gray-800 text-xs">
              {(['ticket', 'map', 'memories', 'people', 'inferences'] as const).map(t => (
                <button
                  key={t}
                  onClick={() => openDrawer(t)}
                  className={`flex-1 py-2.5 ${drawerTab === t ? 'bg-gray-800 text-white' : 'text-gray-500'}`}
                >
                  {{ ticket: '车票', map: '线路', memories: '记忆', people: '人物', inferences: '理解' }[t]}
                </button>
              ))}
            </nav>
            <div className="p-4 text-sm space-y-3">
              {!drawerData && <p className="text-gray-500">正在翻开车票...</p>}
              {drawerData?.error && <p className="text-red-400">{drawerData.error}</p>}
              {drawerTab === 'ticket' && drawerData && (
                <div className="space-y-2 font-mono text-xs">
                  <div>乘客：<span className="text-gray-300">{drawerData.nickname ?? '匿名'}</span></div>
                  <div>年龄：<span className="text-gray-300">{drawerData.age ?? '?'}</span></div>
                  <div>城市：<span className="text-gray-300">{drawerData.current_city ?? '?'}</span></div>
                  <div>换乘：<span className="text-gray-300">{drawerData.transfer_count}</span></div>
                  <div>互动：<span className="text-gray-300">{drawerData.interaction_count}</span></div>
                </div>
              )}
              {drawerTab === 'map' && drawerData && (
                <div className="space-y-1.5">
                  {(drawerData.nodes ?? []).map((n: any, i: number) => (
                    <div key={i} className="text-xs">
                      <span className="text-gray-500">{n.year ?? '?'} </span>
                      <span className={n.type === 'transfer' ? 'text-amber-400' : n.type === 'confirmed' ? 'text-gray-300' : 'text-gray-600'}>
                        {n.type === 'transfer' ? '⇄' : n.type === 'confirmed' ? '◆' : '◇'} {n.title}
                      </span>
                    </div>
                  ))}
                  {(drawerData.nodes ?? []).length === 0 && <p className="text-gray-600 text-xs">尚无已识别的节点</p>}
                </div>
              )}
              {drawerTab === 'memories' && drawerData && (
                <div className="space-y-2">
                  {(drawerData.memories ?? []).map((m: any) => (
                    <div key={m.id} className="border border-gray-800 rounded p-2.5 text-xs">
                      <div className="text-amber-400/80">[{m.card_type}]</div>
                      <div className="text-gray-200 mt-1">{m.title}</div>
                      {m.content && <div className="text-gray-500 mt-1">{m.content}</div>}
                    </div>
                  ))}
                  {(drawerData.memories ?? []).length === 0 && <p className="text-gray-600 text-xs">这节车厢还没有亮起记忆卡</p>}
                </div>
              )}
              {drawerTab === 'people' && drawerData && (
                <div className="space-y-2">
                  {(drawerData.people ?? []).map((p: any) => (
                    <div key={p.id} className="border border-gray-800 rounded p-2.5 text-xs">
                      <div className="text-blue-400/80">{p.name}</div>
                      <div className="text-gray-400 mt-0.5">
                        {p.relation_type}{p.support_type ? ` · ${p.support_type}` : ''}
                      </div>
                    </div>
                  ))}
                  {(drawerData.people ?? []).length === 0 && <p className="text-gray-600 text-xs">这趟旅程还没有记录同行的人</p>}
                </div>
              )}
              {drawerTab === 'inferences' && drawerData && (
                <div className="space-y-3">
                  {(drawerData.inferences ?? []).map((inf: any) => (
                    <div key={inf.id} className="border border-gray-800 rounded p-2.5 text-xs">
                      <div className="text-gray-200">{inf.content}</div>
                      {inf.supporting_evidence && <div className="text-gray-500 mt-1">依据：{inf.supporting_evidence}</div>}
                      <div className="flex items-center justify-between mt-2 text-gray-500">
                        <span>置信度 {Math.round((inf.confidence ?? 0) * 100)}%</span>
                        <button
                          onClick={() => markInferenceWrong(inf.id)}
                          className="text-red-400/80 hover:text-red-300"
                        >
                          这不准确
                        </button>
                      </div>
                    </div>
                  ))}
                  {(drawerData.trait_signals ?? []).length > 0 && (
                    <div className="pt-2 border-t border-gray-800">
                      <div className="text-gray-500 text-xs mb-2">行为信号（非诊断）</div>
                      {(drawerData.trait_signals ?? []).map((t: any) => (
                        <div key={t.id} className="text-xs text-gray-400">
                          {t.signal_type} · {Math.round((t.intensity ?? 0) * 100)}%
                        </div>
                      ))}
                    </div>
                  )}
                  {(drawerData.inferences ?? []).length === 0 && <p className="text-gray-600 text-xs">暂无系统推断</p>}
                </div>
              )}
            </div>
            <div className="p-4 border-t border-gray-800 space-y-2">
              <button
                onClick={() => generateChapters()}
                disabled={!!toolBusy || session.interaction_count < 5}
                className="block w-full text-center text-xs px-3 py-2 border border-gray-700 rounded hover:bg-gray-800 disabled:opacity-30"
              >
                {toolBusy === 'chapters' ? '正在整理...' : '整理人生章节'}
              </button>
              <button
                onClick={generateTransferNodes}
                disabled={!!toolBusy || session.interaction_count < 8}
                className="block w-full text-center text-xs px-3 py-2 border border-amber-700/50 text-amber-400/80 rounded hover:bg-amber-950/30 disabled:opacity-30"
              >
                {toolBusy === 'transfer' ? '正在核对...' : '识别换乘站'}
              </button>
              {toolMsg && <p className="text-xs text-gray-500 text-center py-1">{toolMsg}</p>}
              <a
                href={`/api/game/sessions/${session.id}/export`}
                className="block text-center text-xs px-3 py-2 border border-gray-700 rounded hover:bg-gray-800"
              >
                导出人生线路摘要
              </a>
              <button
                onClick={deleteAll}
                className="block w-full text-center text-xs px-3 py-2 border border-red-900/50 text-red-400/80 rounded hover:bg-red-950/30"
              >
                删除全部个人数据
              </button>
              <Link href="/" className="block text-center text-xs text-gray-600 py-1">返回首页</Link>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
