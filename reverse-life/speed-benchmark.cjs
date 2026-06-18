const fs = require('fs');

const BASE = process.env.SPEED_BASE_URL || 'http://localhost:3000';
const RUNS = Number(process.env.SPEED_RUNS || 1);
const REPORT_PATH = process.env.SPEED_REPORT_PATH || 'speed-benchmark-report.json';

const steps = [
  ['opening_name', 'sse', { message: 'Lin Wan' }],
  ['opening_age', 'sse', { message: '32' }],
  ['opening_city', 'sse', { message: 'Ningbo' }],
  ['opening_choice_work', 'sse', { choice_id: 'work' }],
  ['opening_person', 'sse', { message: 'My partner Xiao Su' }],
  ['opening_reason', 'sse', { message: 'She worries about me and supports my move into AI software.' }],
  ['opening_luggage', 'sse', { choice_id: 'work' }],
  ['opening_recent_person', 'sse', { message: 'Xiao Su has still been the most important person this year.' }],
  ['opening_relation', 'sse', { message: 'We talk often. She gives me support and reminds me not to carry everything alone.' }],
  ['past_route_1', 'sse', { choice_id: 'work_origin' }],
  ['past_route_2', 'sse', { message: 'I studied mechanical engineering, worked in a factory for two years, then changed direction toward programming.' }],
  ['past_route_3', 'sse', { message: 'When I changed direction, my mother strongly disagreed and thought I was giving up stability.' }],
  ['past_route_4', 'sse', { message: 'In 2018 I moved to Ningbo alone and started as a junior developer.' }],
  ['past_route_5', 'sse', { message: 'Now I work on the backend of an AI product with a small team. It is stressful, but I like it.' }],
];

function now() {
  return performance.now();
}

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, index))];
}

async function timedJson(label, url, options = {}) {
  const start = now();
  const res = await fetch(url, options);
  const text = await res.text();
  const totalMs = Math.round(now() - start);
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}

  return {
    label,
    kind: 'json',
    status: res.status,
    totalMs,
    bytes: text.length,
    json,
  };
}

async function timedSse(label, url, body) {
  const start = now();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const headersAt = now();
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let firstEventAt = null;
  let firstTextAt = null;
  let narrativeAt = null;
  let error = null;
  let chars = 0;

  if (reader) {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const receivedAt = now();
      if (firstEventAt == null) firstEventAt = receivedAt;
      buffer += decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const line = block.split('\n').find(item => item.startsWith('data: '));
        if (!line) continue;
        let event;
        try {
          event = JSON.parse(line.slice(6));
        } catch {
          continue;
        }
        if (event.type === 'text_delta') {
          if (firstTextAt == null) firstTextAt = receivedAt;
          chars += String(event.data || '').length;
        } else if (event.type === 'narrative') {
          narrativeAt = receivedAt;
        } else if (event.type === 'error') {
          error = event.data?.message || 'unknown SSE error';
        }
      }
    }
  }

  const totalAt = now();
  return {
    label,
    kind: 'sse',
    status: res.status,
    headersMs: Math.round(headersAt - start),
    firstEventMs: firstEventAt == null ? null : Math.round(firstEventAt - start),
    firstTextMs: firstTextAt == null ? null : Math.round(firstTextAt - start),
    narrativeMs: narrativeAt == null ? null : Math.round(narrativeAt - start),
    totalMs: Math.round(totalAt - start),
    chars,
    error,
  };
}

async function runOne(runIndex) {
  const samples = [];
  const settings = await timedJson('settings', `${BASE}/api/settings`);
  samples.push(redactSettings(settings));

  const session = await timedJson('create_session', `${BASE}/api/game/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  samples.push({ ...session, json: undefined });

  const sessionId = session.json?.session?.id;
  if (!sessionId) throw new Error('create_session did not return a session id');

  const messageUrl = `${BASE}/api/game/sessions/${sessionId}/messages`;
  for (const [label, kind, body] of steps) {
    if (kind === 'sse') samples.push(await timedSse(label, messageUrl, body));
  }

  samples.push(await timedJson('generate_chapters', `${BASE}/api/game/sessions/${sessionId}/chapters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force: true }),
  }).then(stripJson));

  const transfer = await timedJson('generate_transfer', `${BASE}/api/game/sessions/${sessionId}/transfer?action=generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  samples.push(stripJson(transfer));

  const firstCandidate = transfer.json?.candidates?.[0];
  if (firstCandidate) {
    const execute = await timedJson('execute_transfer', `${BASE}/api/game/sessions/${sessionId}/transfer?action=execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        node_id: firstCandidate.node_id,
        change_variables: [
          'real options: stay in the factory, switch to programming, or learn part time first',
          'influencers: mother objected, Xiao Su supported',
          'resources: mechanical background, limited savings, evenings for study',
          'change intent: get better information and support earlier',
          'acceptable loss: some stability and old relationships',
        ].join('\n'),
      }),
    });
    samples.push(stripJson(execute));

    if (execute.status >= 200 && execute.status < 300) {
      samples.push(await timedSse('parallel_station_1', messageUrl, { choice_id: 'ask_help' }));
    }
  }

  await fetch(`${BASE}/api/game/sessions?id=${encodeURIComponent(sessionId)}`, { method: 'DELETE' }).catch(() => {});
  return { runIndex, samples };
}

function redactSettings(sample) {
  const settings = sample.json;
  return {
    ...stripJson(sample),
    llmConfigured: Boolean(settings && settings.api_key_set),
    provider: settings?.provider || null,
    model: settings?.model || null,
  };
}

function stripJson(sample) {
  const { json, ...rest } = sample;
  return rest;
}

function summarize(runs) {
  const byLabel = new Map();
  for (const run of runs) {
    for (const sample of run.samples) {
      if (!byLabel.has(sample.label)) byLabel.set(sample.label, []);
      byLabel.get(sample.label).push(sample);
    }
  }

  return [...byLabel.entries()].map(([label, samples]) => {
    const totals = samples.map(sample => sample.totalMs).filter(Number.isFinite);
    const firstTexts = samples.map(sample => sample.firstTextMs).filter(Number.isFinite);
    return {
      label,
      kind: samples[0]?.kind,
      count: samples.length,
      status: [...new Set(samples.map(sample => sample.status))].join(','),
      firstTextP50Ms: percentile(firstTexts, 50),
      firstTextP95Ms: percentile(firstTexts, 95),
      totalP50Ms: percentile(totals, 50),
      totalP95Ms: percentile(totals, 95),
    };
  });
}

function printSummary(summary) {
  console.log(`Speed benchmark: ${BASE} (${RUNS} run${RUNS === 1 ? '' : 's'})`);
  console.log('label,status,first_text_p50_ms,first_text_p95_ms,total_p50_ms,total_p95_ms');
  for (const row of summary) {
    console.log([
      row.label,
      row.status,
      row.firstTextP50Ms ?? '',
      row.firstTextP95Ms ?? '',
      row.totalP50Ms ?? '',
      row.totalP95Ms ?? '',
    ].join(','));
  }
}

function detectLlmConfigured(runs) {
  return runs.some(run => run.samples.some(sample => sample.label === 'settings' && sample.llmConfigured));
}

function assertLatencyBudgets(summary, runs) {
  const llmConfigured = detectLlmConfigured(runs);
  const firstTextBudget = Number(
    process.env.SPEED_FIRST_TEXT_P95_MS || (llmConfigured ? 3000 : 500),
  );
  const totalBudget = Number(
    process.env.SPEED_TOTAL_P95_MS || (llmConfigured ? 30000 : 1000),
  );

  const failures = [];
  for (const row of summary) {
    const hasBadStatus = String(row.status)
      .split(',')
      .some(status => Number(status) < 200 || Number(status) >= 400);
    if (hasBadStatus) failures.push(`${row.label}: HTTP status ${row.status}`);

    if (row.kind === 'sse' && row.firstTextP95Ms != null && row.firstTextP95Ms > firstTextBudget) {
      failures.push(`${row.label}: first_text_p95 ${row.firstTextP95Ms}ms > ${firstTextBudget}ms`);
    }
    if (row.totalP95Ms != null && row.totalP95Ms > totalBudget) {
      failures.push(`${row.label}: total_p95 ${row.totalP95Ms}ms > ${totalBudget}ms`);
    }
  }

  console.log(`Latency budget: first_text_p95<=${firstTextBudget}ms, total_p95<=${totalBudget}ms (${llmConfigured ? 'LLM' : 'local'} path)`);
  if (failures.length > 0) {
    throw new Error(`Speed benchmark failed:\n${failures.map(item => `- ${item}`).join('\n')}`);
  }
}

async function main() {
  if (!Number.isFinite(RUNS) || RUNS < 1) throw new Error('SPEED_RUNS must be >= 1');
  const runs = [];
  for (let i = 0; i < RUNS; i += 1) {
    runs.push(await runOne(i + 1));
  }
  const summary = summarize(runs);
  const report = {
    baseUrl: BASE,
    generatedAt: new Date().toISOString(),
    runs,
    summary,
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
  printSummary(summary);
  assertLatencyBudgets(summary, runs);
  console.log(`Report written to ${REPORT_PATH}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
