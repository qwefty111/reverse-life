import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <div className="max-w-xl">
        <p className="text-sm tracking-[0.3em] text-gray-400 mb-4">REVERSE · LIFE</p>
        <h1 className="text-6xl font-bold mb-6 tracking-tight">逆转人生</h1>
        <p className="text-lg text-gray-600 mb-3">
          用你的真实人生碎片，重走一个<span className="font-semibold text-gray-900">「如果当初」</span>。
        </p>
        <p className="text-sm text-gray-400 mb-10 leading-relaxed">
          看见另一条人生，与当下和解，决定下一步。
        </p>
        <div className="flex gap-3 justify-center flex-wrap">
          <Link
            href="/game"
            className="bg-gray-900 text-white px-8 py-3 rounded-lg hover:bg-black transition border border-gray-800"
          >
            🚂 登上《回程》列车
          </Link>
          <Link
            href="/collect"
            className="bg-black text-white px-6 py-3 rounded-lg hover:bg-gray-800 transition text-sm"
          >
            逆转人生（旧版）
          </Link>
          <Link
            href="/settings"
            className="border border-gray-300 px-6 py-3 rounded-lg hover:bg-gray-50 transition"
          >
            配置 LLM
          </Link>
        </div>
        <div className="mt-16 grid grid-cols-4 gap-2 text-xs text-gray-400">
          <div>① 采集</div>
          <div>② 脉络</div>
          <div>③ 逆转</div>
          <div>④ 收口</div>
        </div>
      </div>
    </main>
  );
}
