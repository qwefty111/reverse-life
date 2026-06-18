/**
 * 《回程》商业化端到端试玩脚本。
 *
 * 目标不是只证明接口没崩，而是模拟真实玩家路径并检查体验质量：
 * - 选择题用 choice_id，不把自由文本塞进选择题
 * - 检查章节/换乘是否出现工程占位文案
 * - 检查章节补充后可以重新生成章节草稿
 * - 检查平行人生是否有空泛按钮
 * - 检查导出是否有有效文本
 *
 * 运行：node e2e-walkthrough.cjs
 */
const fs = require('fs');

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3000';
const log = [];
const warnings = [];

function record(step, data) {
  const entry = { step, time: new Date().toISOString(), ...data };
  log.push(entry);
  const status = data.error ? '❌' : (data.ok === false ? '⚠️' : '✅');
  console.log(`${status} [${step}] ${data.summary || data.error || ''}`);
}

function warn(step, message, extra = {}) {
  warnings.push({ step, message, ...extra });
  record(step, { ok: false, summary: message, ...extra });
}

async function createSession() {
  const r = await fetch(`${BASE}/api/game/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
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
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    record('message_error', { error: `HTTP ${r.status}: ${txt.slice(0, 200)}` });
    return null;
  }

  const text = await r.text();
  const lines = text.split('\n').filter(line => line.startsWith('data: '));
  let narrative = null;
  let accumulated = '';
  let hasError = false;
  let errorMsg = '';

  for (const line of lines) {
    try {
      const evt = JSON.parse(line.slice(6));
      if (evt.type === 'text_delta') accumulated += evt.data;
      else if (evt.type === 'narrative') narrative = evt.data;
      else if (evt.type === 'error') {
        hasError = true;
        errorMsg = evt.data?.message;
      }
    } catch {}
  }

  const label = choiceId ? `choice:${choiceId}` : message;
  const summary = narrative
    ? `[${label}] → action=${narrative.next_action}, choices=${narrative.choices?.length ?? 0}, text=${accumulated.length}字`
    : (hasError ? `error: ${errorMsg}` : 'no narrative event');
  record('message', {
    ok: !!narrative && !hasError,
    summary,
    text: accumulated,
    narrative,
    error: hasError ? errorMsg : undefined,
  });

  checkNarrativeQuality(label, accumulated, narrative);
  if (narrative) narrative._text = accumulated;
  return narrative;
}

function checkNarrativeQuality(label, text, narrative) {
  const bannedLabels = ['继续往前', '停下来想想', '回头看看来时的路'];
  const labels = narrative?.choices?.map(choice => choice.label) ?? [];
  const badChoice = labels.find(choice => bannedLabels.includes(choice));
  if (badChoice) warn('quality_choice', `出现空泛按钮：${badChoice}`, { label });
  if (/已记录|请继续填写/.test(text)) warn('quality_copy', '出现机械记录式反馈', { label, text });
  if (/你天生就是|你一定是|患有|诊断/.test(text)) warn('quality_safety', '出现诊断或绝对化表达', { label, text });
}

async function generateChapters(sessionId, supplement) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/chapters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force: true, ...(supplement ? { supplement } : {}) }),
  });
  const d = await r.json();
  const titles = (d.stages ?? []).map(stage => stage.title);
  record(supplement ? 'chapter_supplement' : 'generate_chapters', {
    ok: r.ok,
    summary: r.ok
      ? `${supplement ? '补充后重排' : '生成'} ${titles.length} 章: ${titles.join(' | ')}`
      : `失败: ${d.error}`,
    stages: d.stages,
    supplement,
    error: r.ok ? undefined : d.error,
  });
  const bad = titles.filter(title => /待补全|待确认|等待命名/.test(title));
  if (bad.length > 0) warn('quality_chapters', `章节仍有工程占位：${bad.join('、')}`);
  if (titles.length < 6) warn('quality_chapters', `章节不足 6 个：${titles.length}`);
  return d.stages;
}

async function patchChapters(sessionId, body, stepName) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/chapters`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  const titles = (d.stages ?? []).map(stage => stage.title);
  record(stepName, {
    ok: r.ok,
    summary: r.ok ? `${titles.length} 章: ${titles.join(' | ')}` : `失败: ${d.error}`,
    stages: d.stages,
    error: r.ok ? undefined : d.error,
  });
  return d.stages;
}

async function generateTransferNodes(sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/transfer?action=generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const d = await r.json();
  const titles = (d.candidates ?? []).map(c => c.event_title || c.original_choice);
  record('generate_transfer', {
    ok: r.ok,
    summary: r.ok ? `识别 ${titles.length} 个换乘站: ${titles.join(' | ')}` : `失败: ${d.error}`,
    candidates: d.candidates,
    error: r.ok ? undefined : d.error,
  });
  const bad = titles.filter(title => /待补全|当前生活$|现在主要生活在/.test(title));
  if (bad.length > 0) warn('quality_transfer', `换乘站仍有泛化占位：${bad.join('、')}`);
  if (titles.length < 3) warn('quality_transfer', `换乘站不足 3 个：${titles.length}`);
  return d.candidates;
}

async function executeTransfer(sessionId, nodeId, changeVar) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/transfer?action=execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
  checkNarrativeQuality('execute_transfer', d.scene?.scene_text ?? '', d.scene);
  return d;
}

async function exportSummary(sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/export`);
  const exportText = await r.text();
  record('export', {
    ok: r.ok && exportText.length > 200,
    summary: `HTTP ${r.status}, 导出 ${exportText.length} 字`,
    textLength: exportText.length,
  });
  if (!r.ok) warn('quality_export', `导出 HTTP ${r.status}`);
  if (exportText.length <= 200) warn('quality_export', `导出文本过短：${exportText.length} 字`);
  if (!exportText.includes('[已确认]')) warn('quality_export', '导出未标注章节确认状态');
  if (!exportText.includes('章节校准记录')) warn('quality_export', '导出缺少章节校准记录');
  if (!exportText.includes('## 当下行动')) warn('quality_export', '导出缺少当下行动记录');
  if (!exportText.includes('行动卡选择')) warn('quality_export', '导出缺少行动卡选择证据');
  if (!exportText.includes('平行人生内容为虚构推演')) warn('quality_export', '导出缺少平行人生虚构边界');
}

async function deleteSessionAndAssertGone(sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions?id=${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  const lookup = await fetch(`${BASE}/api/game/sessions?id=${encodeURIComponent(sessionId)}`);
  const story = await fetch(`${BASE}/api/game/sessions/${sessionId}/story`);
  const ok = r.ok && lookup.status === 404 && story.status === 404;
  record('delete_session', {
    ok,
    summary: ok
      ? '删除成功，存档与故事读取均返回 404'
      : `删除校验异常：delete=${r.status}, lookup=${lookup.status}, story=${story.status}`,
  });
  if (!ok) warn('quality_delete', '删除后仍可读取存档或故事', {
    deleteStatus: r.status,
    lookupStatus: lookup.status,
    storyStatus: story.status,
  });
}

async function assertContentReadiness() {
  const r = await fetch(`${BASE}/api/admin/content-readiness`);
  const d = await r.json();
  const ok = d.content?.approved_for_commercial_content_review === true;
  record('content_readiness', {
    ok,
    summary: ok
      ? `节点 ${d.content.node_count} 个，内容机器检查通过`
      : `内容检查未通过: ${(d.content?.issues ?? []).join(' | ')}`,
    data: d,
  });
}

async function main() {
  console.log('=== 《回程》商业化端到端试玩 ===\n');
  await assertContentReadiness();

  const sessionId = await createSession();
  if (!sessionId) return;

  await sendMessage(sessionId, '林晚');
  await sendMessage(sessionId, '32岁');
  await sendMessage(sessionId, '宁波');
  await sendMessage(sessionId, '', 'work');
  await sendMessage(sessionId, '我女朋友小苏');
  await sendMessage(sessionId, '她会担心我，也一直支持我转行做 AI 软件开发');
  await sendMessage(sessionId, '', 'work');
  await sendMessage(sessionId, '最近一年最重要的人还是小苏');
  await sendMessage(sessionId, '经常联系，她给我陪伴和支持，也提醒我别把自己压得太紧');
  await sendMessage(sessionId, '', 'work_origin');

  // 补充真实人生线索，模拟玩家在来时路线段继续讲述。
  await sendMessage(sessionId, '我大学学的是机械，毕业后先在工厂干了两年，25岁才转行做编程');
  await sendMessage(sessionId, '转行的时候我妈特别反对，觉得我放弃铁饭碗不靠谱');
  await sendMessage(sessionId, '2018年我一个人来宁波，谁都不认识，从初级程序员做起');
  const chapterPrompt = await sendMessage(sessionId, '现在负责一个 AI 产品的后端，团队 5 个人，压力挺大但也算喜欢');
  if (!chapterPrompt?.choices?.some(c => c.id === 'tool_generate_chapters')) {
    warn('quality_inline_flow', '来时路线结束后缺少剧情内章节整理按钮', { choices: chapterPrompt?.choices });
  }

  await generateChapters(sessionId);
  let chapters = await generateChapters(sessionId, '章节补充：下班后自学编程的那半年很重要，它不是空档，而是转行真正开始的地方。');
  if (chapters?.[1]) {
    chapters = await patchChapters(
      sessionId,
      { stage_id: chapters[1].id, title: '在工厂和下班自学之间摇摆', confirmed: false },
      'chapter_title_edit',
    );
  } else {
    warn('quality_chapters', '章节改名缺少可操作的第 2 章');
  }
  if (chapters?.length >= 4) {
    const order = [...chapters];
    const [moving] = order.splice(1, 1);
    order.splice(3, 0, moving);
    chapters = await patchChapters(
      sessionId,
      { order_ids: order.map(stage => stage.id) },
      'chapter_reorder',
    );
  } else {
    warn('quality_chapters', '章节调序缺少足够章节');
  }
  if (chapters?.length >= 6) {
    chapters = await patchChapters(
      sessionId,
      { stage_id: chapters[chapters.length - 2].id, action: 'seal' },
      'chapter_seal',
    );
  } else {
    warn('quality_chapters', '章节封存缺少足够章节');
  }
  chapters = await patchChapters(sessionId, { confirm_all: true }, 'chapter_confirm_all');
  const candidates = await generateTransferNodes(sessionId);
  if (!candidates || candidates.length === 0) {
    warn('walkthrough_blocked', '无换乘站候选，终止平行人生测试');
    writeLog();
    return;
  }

  const firstCandidate = candidates[0];
  const transferResult = await executeTransfer(
    sessionId,
    firstCandidate.node_id,
    [
      '1. 当时真正有哪些选项：继续工厂稳定路线、转行编程、先兼职学习。',
      '2. 谁影响决定：妈妈反对，小苏支持，我自己想要更多成长。',
      '3. 当时行李：机械背景、少量存款、下班后学习时间、没有行业人脉。',
      '4. 真正想改变：更早获得信息和支持，更少孤军奋战。',
      '5. 愿意失去：可能失去工厂稳定感和部分旧关系。',
    ].join('\n'),
  );

  if (!transferResult?.scene) {
    warn('walkthrough_blocked', '换乘执行失败，终止');
    writeLog();
    return;
  }

  let currentChoices = transferResult.scene.choices;
  let lastNarrative = null;
  for (let station = 1; station <= 5; station++) {
    const choice = station === 5
      ? (currentChoices?.find(c => c.id === 'compare') ?? currentChoices?.[0])
      : currentChoices?.[0];
    if (!choice) {
      warn('walkthrough_blocked', `平行人生第 ${station} 站无选项`);
      break;
    }
    const narrative = await sendMessage(sessionId, '', choice.id);
    lastNarrative = narrative;
    currentChoices = narrative?.choices;
  }

  if (!/两张车票|虚构推演/.test(lastNarrative?._text ?? '')) {
    warn('quality_comparison', '平行人生五站后没有进入清晰的人生对照', { text: lastNarrative?._text ?? '' });
  }

  const actionChoice = currentChoices?.find(c => c.id === 'make_action_card');
  if (!actionChoice) {
    warn('quality_action_card', '人生对照后缺少当下行动卡入口', { choices: currentChoices });
  } else {
    const actionNarrative = await sendMessage(sessionId, '', actionChoice.id);
    if (!/行动卡|带回现在|一小步/.test(actionNarrative?._text ?? '') || !/72 小时|72小时/.test(actionNarrative?._text ?? '')) {
      warn('quality_action_card', '行动卡文案不够明确', { text: actionNarrative?._text ?? '' });
    }
    const commitChoice = actionNarrative?.choices?.find(c => c.id === 'action_timebox')
      ?? actionNarrative?.choices?.[0];
    if (commitChoice) {
      const committed = await sendMessage(sessionId, '', commitChoice.id);
      if (!/写在行动卡|不是保证|不是誓言/.test(committed?._text ?? '')) {
        warn('quality_action_card', '行动卡选择后缺少低风险确认文案', { text: committed?._text ?? '' });
      }
    } else {
      warn('quality_action_card', '行动卡缺少具体行动选项');
    }
  }

  await exportSummary(sessionId);
  await deleteSessionAndAssertGone(sessionId);
  writeLog();
}

function writeLog() {
  fs.writeFileSync('e2e-walkthrough-log.json', JSON.stringify({ log, warnings }, null, 2), 'utf8');
  console.log(`\n总计 ${log.length} 步，${warnings.length} 个体验警告`);
  console.log('详见 e2e-walkthrough-log.json');
}

main().catch(error => {
  console.error('走查脚本异常:', error);
  writeLog();
});
