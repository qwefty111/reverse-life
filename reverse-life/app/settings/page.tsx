'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function SettingsPage() {
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [msg, setMsg] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/settings')
      .then(r => r.json())
      .then(d => {
        if (d?.base_url) {
          setBaseUrl(d.base_url);
          setApiKey('');
          setModel(d.model);
        }
      })
      .catch(() => setMsg({ type: 'error', text: '加载配置失败' }));
  }, []);

  async function save() {
    setSaving(true);
    setMsg({ type: 'info', text: '保存中...' });
    try {
      const r = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_url: baseUrl, api_key: apiKey, model }),
      });
      if (r.ok) {
        setMsg({ type: 'success', text: '已保存' });
      } else {
        const d = await r.json();
        setMsg({ type: 'error', text: `保存失败：${JSON.stringify(d.error)}` });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: `网络错误：${e.message}` });
    }
    setSaving(false);
  }

  async function test() {
    setTesting(true);
    setMsg({ type: 'info', text: '测试连接中...' });
    try {
      const r = await fetch('/api/llm/test', { method: 'POST' });
      const d = await r.json();
      if (r.ok) {
        setMsg({ type: 'success', text: `连接成功。模型返回：${d.sample}` });
      } else {
        setMsg({ type: 'error', text: `失败：${d.error}` });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: `网络错误：${e.message}` });
    }
    setTesting(false);
  }

  return (
    <main className="max-w-xl mx-auto p-8">
      <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">← 返回首页</Link>
      <h1 className="text-2xl font-bold mt-4 mb-2">LLM 配置</h1>
      <p className="text-sm text-gray-500 mb-8">
        生产环境默认读取 .env 中的 LLM_BASE_URL / LLM_API_KEY / LLM_MODEL。
        页面保存的配置仅在 ALLOW_DB_LLM_SETTINGS=1 的本地开发模式下启用，API Key 保存后不会回显。
      </p>

      <div className="space-y-5">
        <label className="block">
          <span className="text-sm font-medium text-gray-700">Base URL</span>
          <input
            className="w-full border rounded-lg p-2.5 mt-1 focus:ring-2 focus:ring-black focus:border-transparent outline-none"
            placeholder="https://open.bigmodel.cn/api/paas/v4"
            value={baseUrl}
            onChange={e => setBaseUrl(e.target.value)}
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-gray-700">API Key</span>
          <input
            className="w-full border rounded-lg p-2.5 mt-1 focus:ring-2 focus:ring-black focus:border-transparent outline-none"
            type="password"
            placeholder="sk-...（保存后不再回显）"
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-gray-700">Model</span>
          <input
            className="w-full border rounded-lg p-2.5 mt-1 focus:ring-2 focus:ring-black focus:border-transparent outline-none"
            placeholder="glm-4-plus / gpt-4o / deepseek-chat / ..."
            value={model}
            onChange={e => setModel(e.target.value)}
          />
        </label>

        <div className="flex gap-2 pt-2">
          <button
            onClick={save}
            disabled={saving || !baseUrl || !apiKey || !model}
            className="bg-black text-white px-5 py-2.5 rounded-lg hover:bg-gray-800 transition disabled:opacity-30"
          >
            {saving ? '保存中...' : '保存'}
          </button>
          <button
            onClick={test}
            disabled={testing}
            className="border border-gray-300 px-5 py-2.5 rounded-lg hover:bg-gray-50 transition disabled:opacity-30"
          >
            {testing ? '测试中...' : '测试连接'}
          </button>
        </div>

        {msg && (
          <div
            className={`p-3 rounded-lg text-sm ${
              msg.type === 'error'
                ? 'bg-red-50 text-red-700'
                : msg.type === 'success'
                ? 'bg-green-50 text-green-700'
                : 'bg-gray-50 text-gray-700'
            }`}
          >
            {msg.text}
          </div>
        )}
      </div>
    </main>
  );
}
