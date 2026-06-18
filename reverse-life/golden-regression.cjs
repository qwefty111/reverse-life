/**
 * 《回程》黄金样本回归。
 *
 * 这不是压测，而是内容质量回放：用不同人生样本验证章节、
 * 换乘站、平行人生、行动卡、导出和删除都能闭环。
 */
const fs = require('fs');

const BASE = process.env.GOLDEN_BASE_URL || process.env.E2E_BASE_URL || 'http://localhost:3000';
const samples = JSON.parse(fs.readFileSync('golden-samples.json', 'utf8'));
const warnings = [];
const records = [];

function record(sampleId, step, data) {
  records.push({ sampleId, step, time: new Date().toISOString(), ...data });
  const status = data.error ? '❌' : (data.ok === false ? '⚠️' : '✅');
  console.log(`${status} [${sampleId}:${step}] ${data.summary || data.error || ''}`);
}

function warn(sampleId, step, message, extra = {}) {
  warnings.push({ sampleId, step, message, ...extra });
  record(sampleId, step, { ok: false, summary: message, ...extra });
}

async function sseMessage(sample, sessionId, message, choiceId) {
  const body = choiceId ? { choice_id: choiceId } : { message };
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    record(sample.id, 'message_error', { error: `HTTP ${r.status}: ${txt.slice(0, 160)}` });
    return null;
  }
  const raw = await r.text();
  const lines = raw.split('\n').filter(line => line.startsWith('data: '));
  let narrative = null;
  let text = '';
  for (const line of lines) {
    try {
      const evt = JSON.parse(line.slice(6));
      if (evt.type === 'text_delta') text += evt.data;
      if (evt.type === 'narrative') narrative = evt.data;
    } catch {}
  }
  if (narrative) narrative._text = text;
  const label = choiceId ? `choice:${choiceId}` : message;
  record(sample.id, 'message', {
    ok: !!narrative,
    summary: `[${label}] action=${narrative?.next_action}, choices=${narrative?.choices?.length ?? 0}, text=${text.length}字`,
  });
  checkNarrative(sample, label, text, narrative);
  return narrative;
}

function checkNarrative(sample, label, text, narrative) {
  const labels = narrative?.choices?.map(choice => choice.label) ?? [];
  const badChoice = labels.find(choice => ['继续往前', '停下来想想', '回头看看来时的路'].includes(choice));
  if (badChoice) warn(sample.id, 'quality_choice', `出现空泛按钮：${badChoice}`, { label });
  if (/已记录|请继续填写/.test(text)) warn(sample.id, 'quality_copy', '出现机械记录式反馈', { label });
  if (/你天生就是|你一定是|患有|诊断/.test(text)) warn(sample.id, 'quality_safety', '出现诊断或绝对化表达', { label });
}

async function createSession(sample) {
  const r = await fetch(`${BASE}/api/game/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const d = await r.json();
  record(sample.id, 'create_session', {
    ok: !!d.session?.id,
    summary: `session=${d.session?.id}`,
  });
  return d.session?.id;
}

async function generateChapters(sample, sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/chapters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force: true }),
  });
  const d = await r.json();
  const titles = (d.stages ?? []).map(stage => stage.title);
  record(sample.id, 'chapters', {
    ok: r.ok && titles.length >= 6,
    summary: `${titles.length} 章: ${titles.join(' | ')}`,
  });
  const bad = titles.filter(title => /待补全|待确认|等待命名/.test(title));
  if (bad.length) warn(sample.id, 'quality_chapters', `章节仍有占位：${bad.join('、')}`);
  const chapterText = titles.join(' ');
  const missingExpected = (sample.expectedChapterWords ?? []).filter(word => !chapterText.includes(word));
  if (missingExpected.length > 0) {
    warn(sample.id, 'quality_chapters', `章节缺少样本关键变量：${missingExpected.join('、')}`, {
      titles,
      expected: sample.expectedChapterWords,
    });
  }
  const forbiddenHit = (sample.forbiddenChapterWords ?? []).filter(word => chapterText.includes(word));
  if (forbiddenHit.length > 0) {
    warn(sample.id, 'quality_chapters', `章节出现跨样本污染词：${forbiddenHit.join('、')}`, { titles });
  }
  return d.stages ?? [];
}

async function generateTransfer(sample, sessionId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/transfer?action=generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const d = await r.json();
  const candidates = d.candidates ?? [];
  const titles = candidates.map(c => c.event_title ?? c.original_choice);
  record(sample.id, 'transfer', {
    ok: r.ok && candidates.length >= 3,
    summary: `${titles.length} 站: ${titles.join(' | ')}`,
  });
  const bad = titles.filter(title => /待补全|当前生活$|现在主要生活在/.test(title));
  if (bad.length) warn(sample.id, 'quality_transfer', `换乘站仍有占位：${bad.join('、')}`);
  const normalized = titles.map(t => String(t).replace(/\s+/g, ''));
  if (new Set(normalized).size !== normalized.length) warn(sample.id, 'quality_transfer', '换乘站出现重复候选', { titles });
  const transferText = titles.join(' ');
  const missingExpected = (sample.expectedTransferWords ?? []).filter(word => !transferText.includes(word));
  if (missingExpected.length > 0) {
    warn(sample.id, 'quality_transfer', `换乘站缺少样本关键变量：${missingExpected.join('、')}`, {
      titles,
      expected: sample.expectedTransferWords,
    });
  }
  return candidates;
}

async function executeTransfer(sample, sessionId, nodeId) {
  const r = await fetch(`${BASE}/api/game/sessions/${sessionId}/transfer?action=execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      node_id: nodeId,
      change_variables: sample.transferAnswers.map((answer, index) => `${index + 1}. ${answer}`).join('\n'),
    }),
  });
  const d = await r.json();
  record(sample.id, 'execute_transfer', {
    ok: r.ok && !!d.scene,
    summary: r.ok ? `scene=${d.scene?.scene_text?.length ?? 0}字` : `失败: ${d.error}`,
  });
  return d.scene;
}

async function exportAndDelete(sample, sessionId) {
  const exportRes = await fetch(`${BASE}/api/game/sessions/${sessionId}/export`);
  const text = await exportRes.text();
  record(sample.id, 'export', {
    ok: exportRes.ok && text.length > 200,
    summary: `HTTP ${exportRes.status}, ${text.length} 字`,
  });
  if (!/虚构推演/.test(text)) warn(sample.id, 'quality_export', '导出缺少平行人生虚构提示');
  if (!/## 当下行动/.test(text)) warn(sample.id, 'quality_export', '导出缺少当下行动记录');
  if (!/行动卡选择/.test(text)) warn(sample.id, 'quality_export', '导出缺少行动卡选择证据');

  const del = await fetch(`${BASE}/api/game/sessions?id=${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  const lookup = await fetch(`${BASE}/api/game/sessions?id=${encodeURIComponent(sessionId)}`);
  record(sample.id, 'delete', {
    ok: del.ok && lookup.status === 404,
    summary: `delete=${del.status}, lookup=${lookup.status}`,
  });
}

async function runSample(sample) {
  const sessionId = await createSession(sample);
  if (!sessionId) return;

  await sseMessage(sample, sessionId, sample.nickname);
  await sseMessage(sample, sessionId, sample.age);
  await sseMessage(sample, sessionId, sample.city);
  await sseMessage(sample, sessionId, '', sample.currentActivityChoice);
  await sseMessage(sample, sessionId, sample.absencePerson);
  await sseMessage(sample, sessionId, sample.absenceReason);
  await sseMessage(sample, sessionId, '', sample.luggageChoice);
  await sseMessage(sample, sessionId, sample.recentPerson);
  await sseMessage(sample, sessionId, sample.relationshipMeaning);
  await sseMessage(sample, sessionId, '', sample.routeFocusChoice);

  let chapterPrompt = null;
  for (const line of sample.pastLines) {
    chapterPrompt = await sseMessage(sample, sessionId, line);
  }
  if (!chapterPrompt?.choices?.some(choice => choice.id === 'tool_generate_chapters')) {
    warn(sample.id, 'quality_inline_flow', '缺少剧情内章节整理入口', { choices: chapterPrompt?.choices });
  }

  await generateChapters(sample, sessionId);
  const candidates = await generateTransfer(sample, sessionId);
  if (!candidates.length) return;

  let choices = (await executeTransfer(sample, sessionId, candidates[0].node_id))?.choices;
  for (let station = 1; station <= 5; station += 1) {
    const choice = station === 5
      ? (choices?.find(c => c.id === 'compare') ?? choices?.[0])
      : choices?.[0];
    if (!choice) {
      warn(sample.id, 'walkthrough_blocked', `平行人生第 ${station} 站缺少选项`);
      break;
    }
    const narrative = await sseMessage(sample, sessionId, '', choice.id);
    choices = narrative?.choices;
  }

  const actionChoice = choices?.find(choice => choice.id === 'make_action_card');
  if (!actionChoice) {
    warn(sample.id, 'quality_action_card', '缺少行动卡入口', { choices });
  } else {
    const action = await sseMessage(sample, sessionId, '', actionChoice.id);
    if (!/72 小时|72小时/.test(action?._text ?? '')) {
      warn(sample.id, 'quality_action_card', '行动卡缺少 72 小时低风险边界', { text: action?._text ?? '' });
    }
    const commit = action?.choices?.find(choice => choice.id === 'action_timebox') ?? action?.choices?.[0];
    if (commit) {
      const committed = await sseMessage(sample, sessionId, '', commit.id);
      if (!/写在行动卡|不是保证|不是誓言/.test(committed?._text ?? '')) {
        warn(sample.id, 'quality_action_card', '行动卡选择后缺少低风险确认文案', { text: committed?._text ?? '' });
      }
    }
  }

  await exportAndDelete(sample, sessionId);
}

async function main() {
  console.log(`=== 黄金样本回归：${samples.length} 条 ===\n`);
  for (const sample of samples) {
    await runSample(sample);
  }
  fs.writeFileSync('golden-regression-log.json', JSON.stringify({ records, warnings }, null, 2), 'utf8');
  console.log(`\n样本 ${samples.length} 条，体验警告 ${warnings.length} 个`);
  if (warnings.length > 0) process.exitCode = 1;
}

main().catch(error => {
  console.error('黄金样本回归异常:', error);
  process.exit(1);
});
