'use client';
import { useState, useMemo } from 'react';
import { pickSequence } from '@/lib/questions';
import Link from 'next/link';

const LEVEL_LABEL: Record<string, string> = {
  L1: '破冰',
  L2: '关系',
  L3: '岔路',
};

const LEVEL_COLOR: Record<string, string> = {
  L1: 'bg-green-100 text-green-700',
  L2: 'bg-blue-100 text-blue-700',
  L3: 'bg-orange-100 text-orange-700',
};

export default function CollectPage() {
  // pickSequence 是确定的，用 useMemo 固定序列避免 hydration 不一致
  const questions = useMemo(() => pickSequence(), []);
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'error' | 'safety'; text: string } | null>(null);

  const q = questions[idx];
  const isLast = idx + 1 >= questions.length;

  async function submit() {
    if (!answer.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch('/api/collect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q.text, answer }),
      });
      const d = await r.json();
      if (d.safety) {
        setMsg({ type: 'safety', text: d.message || '检测到高危内容，请联系专业人士：希望 24 热线 400-161-9995' });
        setBusy(false);
        return;
      }
      if (!r.ok) {
        setMsg({ type: 'error', text: d.error || '提交失败' });
        setBusy(false);
        return;
      }
      setSavedCount(c => c + 1);
      setAnswer('');
      if (!isLast) setIdx(idx + 1);
    } catch (e: any) {
      setMsg({ type: 'error', text: `网络错误：${e.message}` });
    }
    setBusy(false);
  }

  return (
    <main className="max-w-2xl mx-auto p-8">
      <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">← 返回首页</Link>

      <div className="mt-4 flex justify-between items-center text-sm text-gray-400">
        <span>第 {idx + 1} / {questions.length} 题</span>
        <span>已采集 {savedCount} 条</span>
      </div>

      {/* 进度条 */}
      <div className="h-1 bg-gray-100 rounded-full mt-3 mb-8 overflow-hidden">
        <div
          className="h-full bg-black transition-all"
          style={{ width: `${((idx + (savedCount > idx ? 1 : 0)) / questions.length) * 100}%` }}
        />
      </div>

      {q && (
        <div className="bg-gray-50 rounded-2xl p-8">
          <span
            className={`inline-block text-xs px-2 py-1 rounded mb-4 ${LEVEL_COLOR[q.level]}`}
          >
            {LEVEL_LABEL[q.level]}
          </span>
          <p className="text-xl mb-6 leading-relaxed">{q.text}</p>
          <textarea
            className="w-full border rounded-lg p-3 min-h-[140px] focus:ring-2 focus:ring-black focus:border-transparent outline-none resize-none"
            placeholder="想到什么写什么，具体一点更好——某个画面、某句话、某个味道..."
            value={answer}
            onChange={e => setAnswer(e.target.value)}
            disabled={busy}
            autoFocus
          />
          <div className="flex justify-between items-center mt-4">
            <button
              onClick={() => setIdx(Math.max(0, idx - 1))}
              disabled={idx === 0 || busy}
              className="text-gray-500 hover:text-gray-700 disabled:opacity-30 text-sm"
            >
              ← 上一题
            </button>
            <button
              onClick={submit}
              disabled={busy || !answer.trim()}
              className="bg-black text-white px-6 py-2.5 rounded-lg disabled:opacity-30 hover:bg-gray-800 transition"
            >
              {busy ? '处理中...' : isLast ? '完成采集' : '下一题'}
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div
          className={`mt-6 p-4 rounded-xl text-sm whitespace-pre-wrap ${
            msg.type === 'safety'
              ? 'bg-orange-50 text-orange-800 border border-orange-200'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {isLast && savedCount >= questions.length && (
        <div className="mt-8 text-center">
          <p className="text-gray-600 mb-4">采集完成。现在，第一次以旁观者的视角看看自己。</p>
          <Link
            href="/timeline"
            className="inline-block bg-green-600 text-white px-8 py-3 rounded-lg hover:bg-green-700 transition"
          >
            查看人生脉络 →
          </Link>
        </div>
      )}
    </main>
  );
}
