/**
 * 《回程》页面级 UI smoke。
 *
 * 不新增 npm 依赖，直接使用本机 Edge/Chrome 的 headless DevTools。
 * 目标是验证真实页面点击流，而不是只验证 API：
 * - 移动端视口可完成首局主路径
 * - 剧情内章节/章节补充/章节标题改签/换乘入口可点击
 * - 平行人生五站后可进入对照与行动卡
 * - 车票抽屉中的导出入口可见
 * - 页面没有横向溢出
 *
 * 运行前请先启动服务：pnpm start
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const BASE = process.env.UI_BASE_URL || 'http://localhost:3000/game';
const DEBUG_PORT = Number(process.env.UI_CDP_PORT || 9333);

function browserPath() {
  const candidates = [
    process.env.UI_BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const found = candidates.find(p => fs.existsSync(p));
  if (!found) throw new Error('未找到 Edge/Chrome，可设置 UI_BROWSER_PATH');
  return found;
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

async function removeDirWithRetry(dir) {
  for (let i = 0; i < 10; i += 1) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch (e) {
      if (i === 9) {
        // Windows 上 Edge 进程 kill 后可能仍锁住 user-data-dir。
        // 清理失败不应导致 ui-smoke 退出码非 0（主流程已通过）。
        console.log(`  (临时目录清理跳过：${path.basename(dir)})`);
        return;
      }
      await sleep(200);
    }
  }
}

async function waitForTargets() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const targets = await getJson(`http://127.0.0.1:${DEBUG_PORT}/json`);
      const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {}
    await sleep(100);
  }
  throw new Error('无法连接 headless 浏览器 DevTools');
}

async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  const handlers = new Map();
  let seq = 0;

  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method && handlers.has(msg.method)) {
      for (const handler of handlers.get(msg.method)) handler(msg.params ?? {}, msg);
    }
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const on = (method, handler) => {
    if (!handlers.has(method)) handlers.set(method, []);
    handlers.get(method).push(handler);
  };

  return { send, on, close: () => ws.close() };
}

function remoteArgText(arg) {
  if (!arg) return '';
  if (Object.prototype.hasOwnProperty.call(arg, 'value')) return String(arg.value);
  return arg.description || arg.unserializableValue || arg.type || '';
}

function formatBrowserIssue(issue) {
  return `[${issue.kind}] ${issue.message}${issue.url ? ` (${issue.url})` : ''}`;
}

function installBrowserIssueCollectors(cdp) {
  const issues = [];
  const push = issue => {
    issues.push({
      ...issue,
      message: String(issue.message || '').slice(0, 500),
      url: issue.url ? String(issue.url).slice(0, 300) : '',
    });
  };

  cdp.on('Runtime.exceptionThrown', params => {
    const details = params.exceptionDetails ?? {};
    push({
      kind: 'runtime-exception',
      message: details.exception?.description || details.text || 'Uncaught page exception',
      url: details.url,
    });
  });

  cdp.on('Runtime.consoleAPICalled', params => {
    if (params.type !== 'error') return;
    push({
      kind: 'console-error',
      message: (params.args ?? []).map(remoteArgText).filter(Boolean).join(' ') || 'console.error',
    });
  });

  cdp.on('Network.loadingFailed', params => {
    if (params.canceled) return;
    push({
      kind: 'network-failed',
      message: `${params.errorText || 'request failed'} ${params.blockedReason || ''}`.trim(),
    });
  });

  cdp.on('Network.responseReceived', params => {
    const response = params.response ?? {};
    if ((response.status ?? 0) < 500) return;
    push({
      kind: 'http-5xx',
      message: `${response.status} ${response.statusText || ''}`.trim(),
      url: response.url,
    });
  });

  return issues;
}

async function evalInPage(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const details = result.exceptionDetails;
    const description = details.exception?.description || details.text || '页面脚本执行失败';
    throw new Error(`${description}\nCDP expression: ${String(expression).slice(0, 300)}`);
  }
  return result.result?.value;
}

// 判断页面是否进入"可交互"状态：出现了输入框，或至少一个剧情选择按钮，
// 或者发送按钮（纯 ask 轮）。流式输出期间 input 不会渲染（busy=true），
// 所以这个判断能区分"文字正在流出"和"这一轮真正结束"。
async function isTurnReady(cdp) {
  return evalInPage(cdp, `
    (() => {
      const hasInput = !!document.querySelector('input');
      const choiceBtns = [...document.querySelectorAll('button')]
        .filter(b => !b.disabled && b.offsetParent !== null);
      const hasChoice = choiceBtns.some(b => {
        const t = (b.innerText || '').trim();
        return t && !['发送', '车票'].some(skip => t.includes(skip)) && !t.startsWith('☰');
      });
      const hasSend = choiceBtns.some(b => (b.innerText || '').includes('发送'));
      return hasInput || hasChoice || hasSend;
    })()
  `);
}

async function waitForText(cdp, text, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let lastText = '';
  // 阶段一：等待目标文本出现在页面上（可能是流式增量，文字到齐不等于流结束）。
  while (Date.now() < deadline) {
    const bodyText = await evalInPage(cdp, 'document.body.innerText');
    lastText = bodyText || '';
    if (bodyText && bodyText.includes(text)) break;
    await sleep(120);
  }
  if (!lastText.includes(text)) {
    throw new Error(`等待页面文本超时：${text}\n当前页面尾部：${lastText.slice(-700)}`);
  }
  // 阶段二：等待这一轮真正结束——页面进入可交互状态（input/choice/发送出现）。
  // 这一步修复流式输出竞态：文字刚流出时 busy 仍为 true，input 尚未渲染。
  const readyDeadline = Date.now() + 8000;
  while (Date.now() < readyDeadline) {
    if (await isTurnReady(cdp)) return;
    await sleep(120);
  }
  // 某些纯过渡文本（如 reload 后的中间态）可能没有交互元素，不强制失败。
}

async function clickText(cdp, text, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const ok = await evalInPage(cdp, `
      (() => {
        const target = [...document.querySelectorAll('button,a')]
          .filter(el => !el.disabled && el.offsetParent !== null)
          .find(el => (el.innerText || '').replace(/\\s+/g, ' ').includes(${JSON.stringify(text)}));
        if (!target) return false;
        target.click();
        return true;
      })()
    `);
    if (ok) return;
    await sleep(120);
  }
  throw new Error(`找不到可点击文本：${text}`);
}

async function typeAndSend(cdp, text) {
  const ok = await evalInPage(cdp, `
    (() => {
      const input = document.querySelector('input');
      if (!input) return false;
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(text)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `);
  if (!ok) throw new Error(`找不到输入框：${text}`);
  await sleep(80);
  await clickText(cdp, '发送');
}

async function assertNoHorizontalOverflow(cdp) {
  const overflow = await evalInPage(cdp, `
    Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
  `);
  if (overflow > 2) throw new Error(`页面出现横向溢出：${overflow}px`);
}

async function main() {
  const profile = fs.mkdtempSync(path.join(process.cwd(), '.runtime', 'ui-smoke-'));
  const browser = spawn(browserPath(), [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp;
  let browserIssues = [];
  try {
    const page = await waitForTargets();
    cdp = await connectCdp(page.webSocketDebuggerUrl);
    browserIssues = installBrowserIssueCollectors(cdp);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    // 先导航一次清掉 localStorage 残留（避免恢复旧 session 导致开场不显示）
    await cdp.send('Page.navigate', { url: BASE });
    await sleep(500);
    await evalInPage(cdp, 'localStorage.clear()');
    await cdp.send('Page.navigate', { url: BASE });

    // 开场物件探索：先看一个物件，再开始正式旅程
    await waitForText(cdp, '你想先做什么');
    await clickText(cdp, '掏出口袋里的车票看看');
    await waitForText(cdp, '本票由乘客自行填写');
    await clickText(cdp, '看够了，开始旅程');
    await waitForText(cdp, '先从你是谁开始吧');
    await typeAndSend(cdp, '林晚');
    await waitForText(cdp, '你今年多大');
    await typeAndSend(cdp, '32岁');
    await waitForText(cdp, '主要生活在哪里');
    await typeAndSend(cdp, '宁波');
    await waitForText(cdp, '在履行一份工作责任');
    await clickText(cdp, '在履行一份工作责任');
    await waitForText(cdp, '谁会最先注意到');
    await typeAndSend(cdp, '我女朋友小苏');
    await waitForText(cdp, '这个人为什么会找你');
    await typeAndSend(cdp, '她会担心我，也一直支持我转行做 AI 软件开发');
    await waitForText(cdp, '工作责任压在前面');
    await clickText(cdp, '工作责任压在前面');
    await waitForText(cdp, '最近一年里');
    await typeAndSend(cdp, '最近一年最重要的人还是小苏');
    await waitForText(cdp, '你们现在还经常联系吗');
    await typeAndSend(cdp, '经常联系，她给我陪伴和支持，也提醒我别把自己压得太紧');
    await waitForText(cdp, '现在的工作是如何形成的');
    await clickText(cdp, '现在的工作是如何形成的');
    await waitForText(cdp, '在进入现在的方向之前');

    await typeAndSend(cdp, '我大学学的是机械，毕业后先在工厂干了两年，25岁才转行做编程');
    await waitForText(cdp, '当时你真正拥有过哪些选择');
    await typeAndSend(cdp, '转行的时候我妈特别反对，觉得我放弃铁饭碗不靠谱');
    await waitForText(cdp, '最后把你推向那条路');
    await typeAndSend(cdp, '2018年我一个人来宁波，谁都不认识，从初级程序员做起');
    await waitForText(cdp, '回头看，这个选择直接改变了什么');
    await typeAndSend(cdp, '现在负责一个 AI 产品的后端，团队 5 个人，压力挺大但也算喜欢');
    await waitForText(cdp, '整理人生章节草稿');
    await clickText(cdp, '整理人生章节草稿');
    await waitForText(cdp, '还有一章需要补充');
    await cdp.send('Page.reload');
    await waitForText(cdp, '上次整理好的章节卡');
    await waitForText(cdp, '还有一章需要补充');
    await clickText(cdp, '还有一章需要补充');
    await waitForText(cdp, '哪一段应该被放回这份章节草稿里');
    await typeAndSend(cdp, '还有一段在培训机构的三年，不只是过渡，也让我确认自己喜欢教学。');
    await waitForText(cdp, '我把你刚补充的那一页也夹进去了');
    await waitForText(cdp, '改一章标题');
    await clickText(cdp, '改一章标题');
    await waitForText(cdp, '你想改哪一章');
    await typeAndSend(cdp, '第2章改成在工厂和下班自学之间摇摆');
    await waitForText(cdp, '盖了一个很浅的改签章');
    await waitForText(cdp, '在工厂和下班自学之间摇摆');
    await waitForText(cdp, '调整章节顺序');
    await clickText(cdp, '调整章节顺序');
    await waitForText(cdp, '哪一张卡的位置不对');
    await typeAndSend(cdp, '第2章移到第4章前面');
    await waitForText(cdp, '重新排好');
    await waitForText(cdp, '暂时封存一章');
    await clickText(cdp, '暂时封存一章');
    await waitForText(cdp, '哪一章先不参与这次路线判断');
    await typeAndSend(cdp, '封存第3章');
    await waitForText(cdp, '只是放进暂存夹');
    await waitForText(cdp, '确认这版路线，识别换乘站');
    await clickText(cdp, '确认这版路线，识别换乘站');
    await waitForText(cdp, '换乘：');
    // 内容个性化断言：换乘候选应该引用玩家开场提到的人物（小苏）。
    // 验证 UX-002/004/006 修复在真实端到端路径上生效。
    const transferText = await evalInPage(cdp, 'document.body.innerText');
    if (!transferText.includes('小苏')) {
      throw new Error('换乘候选未个性化：页面换乘区域未出现玩家提到的人物"小苏"');
    }
    await cdp.send('Page.reload');
    await waitForText(cdp, '以下站点支持改签');
    await waitForText(cdp, '换乘：');
    await clickText(cdp, '换乘：');

    await waitForText(cdp, '当时真正有哪些选项');
    await typeAndSend(cdp, '继续工厂稳定路线、转行编程、先兼职学习。');
    await cdp.send('Page.reload');
    await waitForText(cdp, '未完成的换乘调查表');
    await waitForText(cdp, '谁影响了那个决定');
    await typeAndSend(cdp, '妈妈反对，小苏支持，我自己想要更多成长。');
    await waitForText(cdp, '当时的你带着哪些行李');
    await typeAndSend(cdp, '机械背景、少量存款、下班后学习时间、没有行业人脉。');
    await waitForText(cdp, '你真正想改变什么');
    await typeAndSend(cdp, '更早获得信息和支持，更少孤军奋战。');
    await waitForText(cdp, '你愿意失去什么');
    await typeAndSend(cdp, '可能失去工厂稳定感和部分旧关系。');

    await waitForText(cdp, '改变后的第一个月');
    await clickText(cdp, '承认陌生，先找一个人求助');
    await waitForText(cdp, '第一份真实机会');
    await clickText(cdp, '接住机会，即使会暴露短板');
    await waitForText(cdp, '我们认识吗');
    await clickText(cdp, '承认这段关系没有发生，先保存原线记忆');
    await waitForText(cdp, '新的缺口');
    await clickText(cdp, '继续承担新的压力');
    await waitForText(cdp, '新的选择');
    await clickText(cdp, '查看两条人生的对照');
    await waitForText(cdp, '平行人生只是虚构推演');
    await clickText(cdp, '打印一张当下行动卡');
    await waitForText(cdp, '带回现在的小事');
    await waitForText(cdp, '72 小时');
    await clickText(cdp, '留出 30 分钟拆一步');
    await waitForText(cdp, '写在行动卡');

    await clickText(cdp, '车票');
    await waitForText(cdp, '导出人生线路摘要');
    await assertNoHorizontalOverflow(cdp);
    await evalInPage(cdp, 'window.confirm = () => true');
    await clickText(cdp, '删除全部个人数据');
    await waitForText(cdp, '这趟旅程中');

    if (browserIssues.length > 0) {
      throw new Error(`页面运行时出现 ${browserIssues.length} 个问题：\n${browserIssues.map(formatBrowserIssue).join('\n')}`);
    }

    console.log('UI smoke passed: mobile first-playthrough path completed.');
  } finally {
    if (cdp) cdp.close();
    browser.kill();
    await waitForExit(browser);
    await removeDirWithRetry(profile);
  }
}

main().catch(error => {
  console.error(`UI smoke failed: ${error.message}`);
  process.exit(1);
});
