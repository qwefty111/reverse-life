'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';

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

export default function GamePage() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'ticket' | 'map' | 'memories' | 'people'>('ticket');
  const [drawerData, setDrawerData] = useState<any>(null);
  const [streamingText, setStreamingText] = useState('');
  const [toolBusy, setToolBusy] = useState<string | null>(null);
  const [toolMsg, setToolMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  async function generateChapters() {
    if (!session || toolBusy) return;
    setToolBusy('chapters'); setToolMsg('正在生成人生章节...');
    try {
      const r = await fetch(`/api/game/sessions/${session.id}/chapters`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      const d = await r.json();
      if (r.ok && d.stages) {
        setToolMsg(`已生成 ${d.stages.length} 个章节`);
        // 把章节以叙事消息形式注入对话流
        const chapterText = d.stages.map((s: any, i: number) =>
          `${i + 1}. ${s.title}${s.start_age ? `（${s.start_age}-${s.end_age ?? '?'}岁）` : ''}`
        ).join('\n');
        setMessages(prev => [...prev, {
          role: 'narrator',
          content: `列车员递给你一张纸。\n\n"这是根据你说的那些，整理出来的人生章节。"\n\n${chapterText}\n\n你看看，哪一章最不像你？哪一章虽然很短，但很重要？`,
          inputHint: '告诉列车员你的想法，或者说"继续"',
          feedbackType: 'scene_response',
        }]);
      } else {
        setToolMsg(d.error || '生成失败');
      }
    } catch (e: any) { setToolMsg(`错误：${e.message}`); }
    setToolBusy(null);
  }

  async function generateTransferNodes() {
    if (!session || toolBusy) return;
    setToolBusy('transfer'); setToolMsg('正在识别换乘站...');
    try {
      const r = await fetch(`/api/game/sessions/${session.id}/transfer?action=generate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const d = await r.json();
      if (r.ok && d.candidates) {
        if (d.candidates.length === 0) {
          setToolMsg('信息不足，继续旅程后再试');
        } else {
          setToolMsg(`识别到 ${d.candidates.length} 个换乘站`);
          const candText = d.candidates.map((c: any, i: number) =>
            `⇄ ${c.event_title ?? c.original_choice}（${c.event_year ?? '?'}）\n  可能改变：${(c.could_change ?? []).join('、')}\n  可能失去：${(c.could_lose ?? []).join('、')}`
          ).join('\n\n');
          setMessages(prev => [...prev, {
            role: 'narrator',
            content: `广播响起：\n\n"本次列车即将进入换乘区段。以下站点支持改签。"\n\n${candText}\n\n你想在哪一站换乘？告诉我，或者输入"继续"留在原线。`,
            choices: d.candidates.map((c: any, i: number) => ({
              id: `transfer_${c.node_id}`,
              label: `换乘：${c.event_title ?? c.original_choice}`,
            })),
            feedbackType: 'route_change',
          }]);
        }
      } else {
        setToolMsg(d.error || '识别失败');
      }
    } catch (e: any) { setToolMsg(`错误：${e.message}`); }
    setToolBusy(null);
  }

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
        setSession(s);
        // 恢复历史消息
        fetch(`/api/game/sessions/${s.id}/story`, {})
          .then(r => r.json())
          .then(d => {
            if (d.messages) {
              setMessages(d.messages.map((m: any) => ({
                role: m.role === 'user' ? 'user' : 'narrator',
                content: m.content,
              })));
            }
          })
          .catch(() => {});
        return;
      } catch {}
    }
    // 没有存档 → 创建
    startNewGame();
  }, []);

  async function startNewGame() {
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
            feedbackType: d.opening.feedback_type,
          }]);
        }
      }
    } catch (e: any) {
      setMessages([{ role: 'system', content: `初始化失败：${e.message}` }]);
    }
    setBusy(false);
  }

  // 发送消息（SSE 流式接收）
  const sendMessage = useCallback(async (content: string, choiceId?: string) => {
    if (!session || busy) return;
    if (!content.trim() && !choiceId) return;

    // 换乘选项拦截：choiceId 以 transfer_ 开头 → 调 transfer execute
    if (choiceId && choiceId.startsWith('transfer_')) {
      const nodeId = Number(choiceId.replace('transfer_', ''));
      setBusy(true);
      setMessages(prev => [...prev, { role: 'user', content: '[确认换乘]' }]);
      try {
        const r = await fetch(`/api/game/sessions/${session.id}/transfer?action=execute`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ node_id: nodeId, change_variables: content || '改变当初的决定' }),
        });
        const d = await r.json();
        if (r.ok && d.scene) {
          setMessages(prev => [...prev, {
            role: 'narrator',
            content: d.scene.scene_text,
            choices: d.scene.choices,
            feedbackType: 'route_change',
          }]);
          // 刷新 session（换乘次数变了）
          const sr = await fetch(`/api/game/sessions?id=${session.id}`);
          const sd = await sr.json();
          if (sd.session) setSession({
            id: sd.session.id, nickname: sd.session.nickname,
            game_state: sd.session.game_state, transfer_count: sd.session.transfer_count,
            interaction_count: sd.session.interaction_count,
          });
        } else {
          setMessages(prev => [...prev, { role: 'narrator', content: `换乘失败：${d.error ?? '未知错误'}` }]);
        }
      } catch (e: any) {
        setMessages(prev => [...prev, { role: 'narrator', content: `网络错误：${e.message}` }]);
      }
      setBusy(false);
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
            } else if (evt.type === 'narrative') {
              narrativeData = evt.data;
            } else if (evt.type === 'unlock') {
              unlockData = evt.data;
            } else if (evt.type === 'error') {
              accumulatedText += `\n\n[错误：${evt.data.message}]`;
              setStreamingText(accumulatedText);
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
          copy[copy.length - 1] = { role: 'narrator', content: `（连接中断：${e.message}）` };
        }
        return copy;
      });
    }
    setBusy(false);
  }, [session, busy]);

  async function openDrawer(tab: typeof drawerTab) {
    if (!session) return;
    setDrawerTab(tab);
    setDrawerOpen(true);
    setDrawerData(null);
    try {
      const r = await fetch(`/api/game/sessions/${session.id}/${tab}`);
      setDrawerData(await r.json());
    } catch {
      setDrawerData({ error: '加载失败' });
    }
  }

  async function deleteAll() {
    if (!session) return;
    if (!confirm('确定删除全部个人数据？此操作不可恢复。')) return;
    await fetch(`/api/game/sessions?id=${session.id}`, { method: 'DELETE' });
    localStorage.removeItem('huicheng_session');
    setSession(null);
    setMessages([]);
    startNewGame();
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
                {text}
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
              placeholder={lastMsg.inputHint || '说点什么...'}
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
              {(['ticket', 'map', 'memories', 'people'] as const).map(t => (
                <button
                  key={t}
                  onClick={() => openDrawer(t)}
                  className={`flex-1 py-2.5 ${drawerTab === t ? 'bg-gray-800 text-white' : 'text-gray-500'}`}
                >
                  {{ ticket: '车票', map: '线路', memories: '记忆', people: '人物' }[t]}
                </button>
              ))}
            </nav>
            <div className="p-4 text-sm space-y-3">
              {!drawerData && <p className="text-gray-500">加载中...</p>}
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
                  {(drawerData.memories ?? []).length === 0 && <p className="text-gray-600 text-xs">尚未解锁记忆卡</p>}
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
                  {(drawerData.people ?? []).length === 0 && <p className="text-gray-600 text-xs">尚未记录人物</p>}
                </div>
              )}
            </div>
            <div className="p-4 border-t border-gray-800 space-y-2">
              <button
                onClick={generateChapters}
                disabled={!!toolBusy || session.interaction_count < 5}
                className="block w-full text-center text-xs px-3 py-2 border border-gray-700 rounded hover:bg-gray-800 disabled:opacity-30"
              >
                {toolBusy === 'chapters' ? '生成中...' : '生成人生章节'}
              </button>
              <button
                onClick={generateTransferNodes}
                disabled={!!toolBusy || session.interaction_count < 8}
                className="block w-full text-center text-xs px-3 py-2 border border-amber-700/50 text-amber-400/80 rounded hover:bg-amber-950/30 disabled:opacity-30"
              >
                {toolBusy === 'transfer' ? '识别中...' : '识别换乘站'}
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
