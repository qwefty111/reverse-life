/**
 * 《回程》商业化原型一键验收。
 *
 * 会执行：
 * 1. 类型、lint、单测、生产构建、Docker 配置、diff 检查
 * 2. 用独立端口启动生产服务
 * 3. 跑 API/SSE 端到端试玩
 * 4. 跑 headless UI smoke
 *
 * 默认端口：3100
 * 默认 DB：.runtime/verify-app.db
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.VERIFY_PORT || 3100);
const BASE = `http://localhost:${PORT}`;
const DB_PATH = process.env.VERIFY_DB_PATH || '.runtime/verify-app.db';
const isWin = process.platform === 'win32';
const localBinExt = isWin ? '.CMD' : '';

function localBin(name) {
  return path.join(process.cwd(), 'node_modules', '.bin', `${name}${localBinExt}`);
}

function commandForBin(name) {
  const local = localBin(name);
  return fs.existsSync(local) ? local : name;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    console.log(`\n$ ${[command, ...args].join(' ')}`);
    const spawnCommand = isWin ? [command, ...args].map(quoteArg).join(' ') : command;
    const spawnArgs = isWin ? [] : args;
    const child = spawn(spawnCommand, spawnArgs, {
      stdio: 'inherit',
      env: { ...process.env, ...options.env },
      shell: isWin,
    });
    child.on('exit', code => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code}`));
    });
    child.on('error', reject);
  });
}

function quoteArg(value) {
  const text = String(value);
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(text)) return text;
  return `"${text.replace(/"/g, '\\"')}"`;
}

function waitForHttp(url, timeout = 20000) {
  const deadline = Date.now() + timeout;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      http.get(url, res => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 500) {
          resolve();
        } else if (Date.now() > deadline) {
          reject(new Error(`HTTP health check failed: ${res.statusCode}`));
        } else {
          setTimeout(attempt, 250);
        }
      }).on('error', err => {
        if (Date.now() > deadline) reject(err);
        else setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

function readHttpText(url, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        text += chunk;
      });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode ?? 0,
          text,
        });
      });
    });
    request.setTimeout(timeout, () => {
      request.destroy(new Error(`HTTP request timed out: ${url}`));
    });
    request.on('error', reject);
  });
}

async function assertHttpContains(label, url, markers) {
  const response = await readHttpText(url);
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error(`${label} returned HTTP ${response.statusCode}`);
  }

  for (const marker of markers) {
    if (!response.text.includes(marker)) {
      throw new Error(`${label} missing marker: ${marker}`);
    }
  }

  console.log(`✅ [admin_smoke] ${label} HTTP ${response.statusCode}, ${response.text.length} chars`);
}

async function runAdminSmoke() {
  console.log('\n=== Admin / Prompt audit smoke ===');
  await assertHttpContains('admin_page', `${BASE}/admin`, ['《回程》运营后台', 'Prompt Slot 审计']);
  await assertHttpContains('prompt_slots', `${BASE}/api/admin/prompt-slots`, [
    'commercial_narrative_prompt_manager',
    'narrative.output_schema',
  ]);
  await assertHttpContains('llm_providers', `${BASE}/api/admin/llm-providers`, [
    'openai_compatible_llm_gateway',
    'providers',
  ]);
  await assertHttpContains('content_readiness', `${BASE}/api/admin/content-readiness`, [
    'flow_version',
    'critical_node_count',
  ]);
}

function waitForExit(child, timeout = 5000) {
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    child.once('exit', finish);
    child.once('close', finish);
    setTimeout(finish, timeout);
  });
}

async function startServer() {
  const nextBin = require.resolve('next/dist/bin/next');
  console.log(`\n$ node ${nextBin} start -p ${PORT}`);
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], {
    stdio: 'inherit',
    env: {
      ...process.env,
      APP_DB_PATH: DB_PATH,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    shell: false,
  });
  server.on('error', error => {
    console.error(`server failed: ${error.message}`);
  });
  await waitForHttp(`${BASE}/game`);
  return server;
}

async function cleanup(server) {
  if (server && !server.killed) {
    server.kill();
    await waitForExit(server);
  }
  for (const file of ['e2e-walkthrough-log.json', 'golden-regression-log.json', 'risk-redteam-log.json']) {
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  }
}

async function main() {
  const runtimeDir = path.dirname(DB_PATH);
  if (!fs.existsSync(runtimeDir)) fs.mkdirSync(runtimeDir, { recursive: true });
  if (fs.existsSync(DB_PATH)) fs.rmSync(DB_PATH, { force: true });

  let server = null;
  try {
    await run(commandForBin('tsc'), ['--noEmit']);
    await run(commandForBin('next'), ['lint']);
    await run(commandForBin('vitest'), ['run', '--config', 'vitest.config.mjs']);
    await run(commandForBin('next'), ['build']);
    await run('docker', ['compose', 'config']);
    await run('git', ['diff', '--check']);

    server = await startServer();
    await runAdminSmoke();

    await run('node', ['risk-redteam.cjs'], {
      env: {
        RISK_BASE_URL: BASE,
        APP_DB_PATH: DB_PATH,
      },
    });
    await run('node', ['e2e-walkthrough.cjs'], {
      env: {
        E2E_BASE_URL: BASE,
        APP_DB_PATH: DB_PATH,
      },
    });
    await run('node', ['golden-regression.cjs'], {
      env: {
        GOLDEN_BASE_URL: BASE,
        APP_DB_PATH: DB_PATH,
      },
    });
    await run('node', ['ui-smoke.cjs'], {
      env: {
        UI_BASE_URL: `${BASE}/game`,
        UI_CDP_PORT: String(PORT + 1000),
        APP_DB_PATH: DB_PATH,
      },
    });
    await run('node', ['speed-benchmark.cjs'], {
      env: {
        SPEED_BASE_URL: BASE,
        SPEED_RUNS: '5',
        APP_DB_PATH: DB_PATH,
      },
    });

    console.log('\nCommercial prototype verification passed.');
  } finally {
    await cleanup(server);
  }
}

main().catch(error => {
  console.error(`\nCommercial prototype verification failed: ${error.message}`);
  process.exit(1);
});
