/**
 * 《回程》信息可视化组件。
 *
 * 把原来抽屉里的纯文字列表变成有画面感的可视化：
 * - VisualTicket：实体车票（渐变/虚线/印章/平行线分支）
 * - VisualRouteMap：来时路线节点连线图
 * - VisualChapters：章节卡序列
 * - VisualParallelCompare：平行人生双线得失对比
 *
 * 全部纯 CSS/SVG/React，不依赖外部图片或库。
 */

import type { ReactNode } from 'react';

// ── 车票 ──

export function VisualTicket({ data }: { data: any }) {
  const nickname = data?.nickname ?? '匿名乘客';
  const age = data?.age ?? '?';
  const city = data?.current_city ?? '未知';
  const transfers = data?.transfer_count ?? 0;
  const interactions = data?.interaction_count ?? 0;
  const isParallel = transfers > 0;

  return (
    <div className="relative overflow-hidden rounded-xl border border-amber-900/40 bg-gradient-to-br from-amber-950/30 via-gray-900 to-gray-950 p-5 shadow-lg">
      {/* 车票顶部锯齿边 */}
      <div className="absolute -top-2 left-0 right-0 flex justify-around opacity-30">
        {Array.from({ length: 20 }).map((_, i) => (
          <div key={i} className="w-2 h-2 bg-gray-950 rounded-full" />
        ))}
      </div>

      {/* 车票标题 */}
      <div className="flex items-center justify-between mb-4 mt-1">
        <div className="font-serif text-amber-200/80 text-sm tracking-[0.3em]">回 程 车 票</div>
        <div className="text-[10px] text-gray-600 font-mono">No. {String(interactions).padStart(4, '0')}</div>
      </div>

      {/* 虚线分隔 */}
      <div className="border-t border-dashed border-amber-900/30 my-3" />

      {/* 乘客信息 */}
      <div className="space-y-2.5">
        <div className="flex justify-between items-baseline">
          <span className="text-[10px] text-gray-500 tracking-wider">乘客姓名</span>
          <span className="font-serif text-lg text-amber-100">{nickname}</span>
        </div>
        <div className="flex justify-between items-baseline">
          <span className="text-[10px] text-gray-500 tracking-wider">已行年数</span>
          <span className="text-sm text-gray-300">{age} 岁</span>
        </div>
        <div className="flex justify-between items-baseline">
          <span className="text-[10px] text-gray-500 tracking-wider">当前到站</span>
          <span className="text-sm text-gray-300">{city}</span>
        </div>
      </div>

      {/* 虚线分隔 */}
      <div className="border-t border-dashed border-amber-900/30 my-3" />

      {/* 线路状态 */}
      <div className="flex justify-between items-center">
        <div>
          <div className="text-[10px] text-gray-500 tracking-wider mb-0.5">当前线路</div>
          <div className={`text-xs font-medium ${isParallel ? 'text-cyan-400' : 'text-gray-400'}`}>
            {isParallel ? `平行线 #${transfers}` : '主线'}
          </div>
        </div>
        {/* 印章效果 */}
        <div className={`relative w-12 h-12 flex items-center justify-center rounded-full border-2 ${
          isParallel ? 'border-cyan-700/50 text-cyan-500/60' : 'border-amber-800/40 text-amber-600/50'
        }`}>
          <div className="text-[8px] font-serif tracking-wider transform rotate-[-15deg] text-center leading-tight">
            {isParallel ? '换乘\n已执行' : '在途'}
          </div>
        </div>
      </div>

      {/* 底部小字 */}
      <div className="mt-4 text-[9px] text-gray-700 text-center font-serif">
        本票由乘客自行填写 · 列车员不代笔
      </div>
    </div>
  );
}

// ── 线路图 ──

export function VisualRouteMap({ nodes }: { nodes: any[] }) {
  if (!nodes || nodes.length === 0) {
    return <p className="text-gray-600 text-xs text-center py-4">路线图尚未亮起</p>;
  }

  return (
    <div className="relative pl-2">
      {/* 垂直时间轴线 */}
      <div className="absolute left-4 top-2 bottom-2 w-px bg-gradient-to-b from-gray-700 via-gray-600 to-gray-800" />

      <div className="space-y-3">
        {nodes.map((n: any, i: number) => {
          const isTransfer = n.type === 'transfer';
          const isConfirmed = n.type === 'confirmed';
          return (
            <div key={i} className="relative flex items-start gap-3 pl-2">
              {/* 节点圆点 */}
              <div className={`relative z-10 w-3 h-3 rounded-full mt-1 flex-shrink-0 ${
                isTransfer
                  ? 'bg-cyan-500 ring-2 ring-cyan-500/30'
                  : isConfirmed
                    ? 'bg-amber-500 ring-2 ring-amber-500/20'
                    : 'bg-gray-600 ring-2 ring-gray-700/30'
              }`} />
              {/* 节点内容 */}
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2">
                  {n.year && <span className="text-[10px] text-gray-600 font-mono flex-shrink-0">{n.year}</span>}
                  <span className={`text-xs ${
                    isTransfer ? 'text-cyan-400' : isConfirmed ? 'text-gray-300' : 'text-gray-500'
                  }`}>
                    {isTransfer && '⇄ '}{n.title}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── 章节卡 ──

export function VisualChapters({ stages }: { stages: any[] }) {
  if (!stages || stages.length === 0) {
    return <p className="text-gray-600 text-xs text-center py-4">章节尚未送到桌面</p>;
  }

  return (
    <div className="space-y-2">
      {stages.map((s: any, i: number) => {
        const isSealed = s.status === 'sealed' || s.confirmed === -1;
        const isConfirmed = s.confirmed === 1;
        return (
          <div
            key={s.id ?? i}
            className={`relative rounded-lg border p-3 transition-all ${
              isSealed
                ? 'border-gray-800 bg-gray-950/50 opacity-50'
                : isConfirmed
                  ? 'border-amber-800/40 bg-amber-950/10'
                  : 'border-gray-700 bg-gray-900/50'
            }`}
          >
            {/* 章节序号 */}
            <div className="flex items-start gap-2">
              <span className="font-serif text-xs text-gray-600 mt-0.5">第{i + 1}章</span>
              <div className="flex-1">
                <div className={`text-xs font-medium ${isSealed ? 'text-gray-600 line-through' : 'text-gray-200'}`}>
                  {s.title}
                </div>
                {(s.start_age || s.end_age) && (
                  <div className="text-[10px] text-gray-600 mt-0.5">
                    {s.start_age ?? '?'}—{s.end_age ?? '?'}岁
                    {s.location ? ` · ${s.location}` : ''}
                  </div>
                )}
              </div>
              {/* 状态标记 */}
              {isConfirmed && (
                <span className="text-[9px] text-amber-600/70 border border-amber-800/30 rounded px-1 py-0.5">已确认</span>
              )}
              {isSealed && (
                <span className="text-[9px] text-gray-700 border border-gray-800 rounded px-1 py-0.5">封存</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── 平行人生双线对比 ──

export function VisualParallelCompare({ data }: { data: any }) {
  // data: { originalSummary, parallelSummary, stateChanges }
  const changes = data?.stateChanges ?? {};
  const dims = [
    { key: 'career', label: '职业' },
    { key: 'relationship', label: '关系' },
    { key: 'economy', label: '经济' },
    { key: 'health', label: '健康' },
    { key: 'self', label: '自我' },
  ];

  return (
    <div className="space-y-3">
      {/* 双线示意 */}
      <div className="flex items-center gap-2 text-[10px] text-gray-500">
        <div className="flex-1 text-center">
          <div className="h-1 bg-gray-600 rounded-full mb-1" />
          <span>原线路</span>
        </div>
        <span className="text-gray-700">vs</span>
        <div className="flex-1 text-center">
          <div className="h-1 bg-cyan-600/60 rounded-full mb-1" />
          <span className="text-cyan-500/70">平行线</span>
        </div>
      </div>

      {/* 得失维度 */}
      {dims.some(d => changes[d.key]) && (
        <div className="space-y-1.5 pt-2 border-t border-gray-800">
          <div className="text-[10px] text-gray-500 mb-1">这条平行线的得失变化</div>
          {dims.map(d => {
            const v = changes[d.key];
            if (!v) return null;
            const isUp = v === 'up';
            const isDown = v === 'down';
            return (
              <div key={d.key} className="flex items-center gap-2 text-xs">
                <span className="text-gray-500 w-8">{d.label}</span>
                <span className={`flex-1 h-1.5 rounded-full ${
                  isUp ? 'bg-emerald-600/50' : isDown ? 'bg-red-700/50' : 'bg-gray-700'
                }`} />
                <span className={`text-[10px] w-8 text-right ${
                  isUp ? 'text-emerald-500' : isDown ? 'text-red-400' : 'text-gray-600'
                }`}>
                  {isUp ? '↑ 得' : isDown ? '↓ 失' : '— 平'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* 虚构标记 */}
      <div className="text-[9px] text-gray-700 text-center font-serif pt-1">
        平行人生为虚构推演 · 非预言或承诺
      </div>
    </div>
  );
}
