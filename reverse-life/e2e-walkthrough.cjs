/**
 * 端到端玩家模拟：走完《回程》完整首局。
 * 调真实 localhost API + 真实 DeepSeek，记录每步响应和卡点。
 *
 * 运行：node e2e-walkthrough.cjs
 */
const fs = require('fs');

const BASE = 'http://localhost:3000';
const log = [];
function record(step, data) {
  const entry = { step, time: new Date().toISOString(), ...data };
  log.push(entry);
  const status = data.error ? '❌' : (data.ok === false ? '⚠️' : '✅');
  console.log(`${status} [${step}] ${data.summary || data.error || ''}`);
}

async function createSession() {
  const r = await fetch(`${BASE}/api/game/sessions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  const d = await r.json();
  record('create_session', {
    ok: !!d.session?.id,
    summary: `session=${d.session?.id}, state=${d.session?.game_state}, opening=${d.opening?.scene_text?.length ?? 0}字`,
    sessionId: d.session?.id,
  });
  return d.session?.id;
}

async function sendMessage(sessionId, message, choiceId) {
  const body = choiceId ? { choice_id: choiceId } : { message };
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    record('message_error', { error: `HTTP ${r.status}: ${txt.slice(0, 200)}` });
    return null;
  }

  // 解析 SSE 流
  const text = await r.text();
  const lines = text.split('\n').filter(l => l.startsWith('data: '));
  let narrative = null, accumulated = '', hasError = false, errorMsg = '';

  for (const line of lines) {
    try {
      const evt = JSON.parse(line.slice(6));
      if (evt.type === 'text_delta') accumulated += evt.data;
      else if (evt.type === 'narrative') narrative = evt.data;
      else if (evt.type === 'error') { hasError = true; errorMsg = evt.data?.message; }
    } catch {}
  }

  const summary = narrative
    ? `action=${narrative.next_action}, choices=${narrative.choices?.length ?? 0}, text=${accumulated.length}字`
    : (hasError ? `error: ${errorMsg}` : 'no narrative event');
  record('message', {
    ok: !!narrative && !hasError,
    summary: `[${message || choiceId}] → ${summary}`,
    text: accumulated,
    narrative,
    error: hasError ? errorMsg : undefined,
  });
  return narrative;
}

async function generateChapters(sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/chapters`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force: true }),
  });
  const d = await r.json();
  record('generate_chapters', {
    ok: r.ok,
    summary: r.ok ? `生成 ${d.stages?.length ?? 0} 章: ${(d.stages ?? []).map(s => s.title).join(' | ')}` : `失败: ${d.error}`,
    stages: d.stages,
    error: r.ok ? undefined : d.error,
  });
  return d.stages;
}

async function generateTransferNodes(sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/transfer?action=generate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  const d = await r.json();
  record('generate_transfer', {
    ok: r.ok,
    summary: r.ok ? `识别 ${d.candidates?.length ?? 0} 个换乘站: ${(d.candidates ?? []).map(c => c.event_title || c.original_choice).join(' | ')}` : `失败: ${d.error}`,
    candidates: d.candidates,
    error: r.ok ? undefined : d.error,
  });
  return d.candidates;
}

async function executeTransfer(sessionId, nodeId, changeVar) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/transfer?action=execute`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ node_id: nodeId, change_variables: changeVar }),
  });
  const d = await r.json();
  record('execute_transfer', {
    ok: r.ok,
    summary: r.ok ? `进入平行人生，route=${d.route?.id}, 场景=${d.scene?.scene_text?.length ?? 0}字` : `失败: ${d.error}`,
    scene: d.scene,
    route: d.route,
    error: r.ok ? undefined : d.error,
  });
  return d;
}

async function main() {
  console.log('=== 《回程》端到端玩家走查 ===\n');

  // 1. 创建会话
  const sessionId = await createSession();
  if (!sessionId) { console.log('❌ 无法创建会话，终止'); return; }

  // 2. 采集阶段：模拟玩家回答（5-6 轮对话采集基础信息）
  const answers = [
    '林晚',                          // 称呼
    '32岁',                          // 年龄
    '宁波',                          // 城市
    '在一家互联网公司做AI软件开发',    // 职业
    '最近最重要的人是我女朋友小苏，她一直在支持我转行', // 重要人物
  ];

  for (let i = 0; i < answers.length; i++) {
    console.log(`\n--- 采集轮次 ${i + 1}/${answers.length} ---`);
    const narrative = await sendMessage(sessionId, answers[i]);
    if (!narrative) {
      record('walkthrough_blocked', { error: `第 ${i + 1} 轮采集失败，终止` });
      break;
    }
    await sleep(500); // 避免 rate limit
  }

  // 3. 继续多采集几轮，确保信息足够生成章节
  for (let i = 0; i < 4; i++) {
    console.log(`\n--- 补充采集 ${i + 1}/4 ---`);
    const extraAnswers = [
      '我大学学的是机械，毕业后先在工厂干了两年，25岁才转行做编程',
      '转行的时候我妈特别反对，觉得我放弃铁饭碗不靠谱',
      '2018年我一个人来宁波，谁都不认识，从初级程序员做起',
      '现在负责一个AI产品的后端，团队5个人，压力挺大但也算喜欢',
    ];
    const narrative = await sendMessage(sessionId, extraAnswers[i]);
    if (!narrative) break;
    await sleep(500);
  }

  // 4. 生成章节
  console.log('\n--- 生成人生章节 ---');
  const stages = await generateChapters(sessionId);

  // 5. 识别换乘站
  console.log('\n--- 识别换乘站 ---');
  const candidates = await generateTransferNodes(sessionId);

  if (!candidates || candidates.length === 0) {
    record('walkthrough_blocked', { error: '无换乘站候选，终止平行人生测试' });
    writeLog();
    return;
  }

  // 6. 执行换乘（选第一个候选）
  console.log('\n--- 执行换乘 ---');
  const firstCandidate = candidates[0];
  const transferResult = await executeTransfer(
    sessionId,
    firstCandidate.node_id,
    firstCandidate.original_choice || firstCandidate.event_title,
  );

  if (!transferResult?.scene) {
    record('walkthrough_blocked', { error: '换乘执行失败，终止' });
    writeLog();
    return;
  }

  // 7. 平行人生 5 站推进（选每个场景的第一个选项）
  console.log('\n--- 平行人生 5 站推进 ---');
  let currentChoices = transferResult.scene.choices; // 第 1 站的选项
  for (let station = 1; station <= 5; station++) {
    console.log(`\n--- 平行人生第 ${station} 站 ---`);
    const choice = currentChoices?.[0];
    if (!choice) {
      record('walkthrough_blocked', { error: `第 ${station} 站无选项可用，choices=${JSON.stringify(currentChoices)}` });
      break;
    }
    const narrative = await sendMessage(sessionId, '', choice.id);
    if (!narrative) {
      record('walkthrough_blocked', { error: `第 ${station} 站推进失败` });
      break;
    }
    // 更新下一站的选项
    currentChoices = narrative.choices;
    await sleep(500);
  }

  // 8. 导出
  console.log('\n--- 导出人生线路 ---');
  const exportR = await fetch(`${BASE}/api/game/sessions/${sessionId}/export`);
  const exportText = await exportR.text();
  record('export', {
    ok: exportR.ok,
    summary: `导出 ${exportText.length} 字`,
    textLength: exportText.length,
  });

  writeLog();
  console.log('\n=== 走查完成，详见 e2e-walkthrough-log.json ===');
}

function writeLog() {
  fs.writeFileSync('e2e-walkthrough-log.json', JSON.stringify(log, null, 2), 'utf8');
  const errors = log.filter(e => e.error);
  const warnings = log.filter(e => e.ok === false && !e.error);
  console.log(`\n总计 ${log.length} 步，${errors.length} 个错误，${warnings.length} 个警告`);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

main().catch(e => {
  console.error('走查脚本异常:', e);
  writeLog();
});
