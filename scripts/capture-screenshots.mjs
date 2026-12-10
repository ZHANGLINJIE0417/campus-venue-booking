/**
 * 【模块职责】基于本机 Chrome 无头模式 + CDP 协议自动跑通 8 个核心页面、校验 1366x768 零横向滚动并保存实测截图
 * 【对应需求编号】NFR06, NFR07, 第8.1节
 * 【负责成员】张林杰
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedDemoDatabase } from '../server/scripts/seed.js';
import { createAppHandler } from '../server/src/app.js';
import { openDatabase } from '../server/src/db.js';
import { addBeijingDays, getBeijingDateStr } from '../server/src/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'docs', 'screenshots');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails;
        this.pageErrors.push(details?.exception?.description || details?.text || 'Runtime exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value || a.description || '').join(' ');
        this.consoleErrors.push(text || 'Console error');
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(`JS Eval Error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async waitFor(predicateJs, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await this.evalJs(`Boolean(${predicateJs})`);
      if (ok) return true;
      await sleep(120);
    }
    throw new Error(`Timeout waiting for: ${predicateJs}`);
  }

  async capturePng(filename) {
    await sleep(350);
    const scrollWidth = await this.evalJs('document.documentElement.scrollWidth');
    const innerWidth = await this.evalJs('window.innerWidth');
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(fullPath, Buffer.from(data, 'base64'));
    return { filename, scrollWidth, innerWidth, noHorizontalOverflow: scrollWidth <= 1366 };
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tempDbPath = path.join(ROOT_DIR, 'data', 'screenshot_demo.db');
  for (const s of ['', '-wal', '-shm']) {
    if (fs.existsSync(tempDbPath + s)) fs.unlinkSync(tempDbPath + s);
  }
  const db = openDatabase(tempDbPath);
  const nowMs = Date.now();
  seedDemoDatabase(db, nowMs);

  const server = http.createServer(createAppHandler(db, { silentLog: true }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const userDataDir = path.join(ROOT_DIR, 'data', 'chrome_profile_tmp');
  fs.rmSync(userDataDir, { recursive: true, force: true });
  fs.mkdirSync(userDataDir, { recursive: true });

  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--window-size=1366,768',
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsBase = null;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timeout')), 15000);
    const onData = (chunk) => {
      const text = chunk.toString();
      const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        wsBase = m[1];
        clearTimeout(timer);
        resolve();
      }
    };
    chrome.stderr.on('data', onData);
    chrome.stdout.on('data', onData);
    chrome.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited prematurely with code ${code}`));
    });
  });

  const debugPort = new URL(wsBase).port;
  const versionInfo = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];

  const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1366,
    height: 768,
    deviceScaleFactor: 2,
    mobile: false
  });

  const results = [];
  const clickNav = async (label) => {
    await cdp.evalJs(`(() => {
      const btns = Array.from(document.querySelectorAll('.nav-btn'));
      const target = btns.find(b => b.textContent.includes(${JSON.stringify(label)}));
      if (!target) throw new Error('Nav button not found: ' + ${JSON.stringify(label)});
      target.click();
    })()`);
  };

  const loginWith = async (username) => {
    await cdp.evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes(${JSON.stringify(username)}));
      if (!btn) throw new Error('Demo button not found');
      btn.click();
    })()`);
    await sleep(100);
    await cdp.evalJs(`document.querySelector('form button[type="submit"]').click()`);
    await cdp.waitFor(`document.querySelector('.topbar') !== null`);
    await sleep(400);
  };

  const logout = async () => {
    await cdp.evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('.user-bar button')).find(b => b.textContent.includes('退出'));
      if (btn) btn.click();
    })()`);
    await cdp.waitFor(`document.querySelector('.login-card') !== null`);
  };

  // 1. 登录页（含 1366x768 桌面 & 390x844 手机溢出核验）
  await cdp.send('Page.navigate', { url: baseUrl });
  await cdp.waitFor(`document.querySelector('.login-card') !== null`);
  results.push(await cdp.capturePng('01-login.png'));

  const mobileChecks = [];
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true
  });
  await sleep(150);
  const loginMobW = await cdp.evalJs('document.documentElement.scrollWidth');
  mobileChecks.push({ page: '01-login', scrollWidth: loginMobW, innerWidth: 390, noHorizontalOverflow: loginMobW <= 390 });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1366, height: 768, deviceScaleFactor: 2, mobile: false
  });
  await sleep(150);

  // 2. student1 登录 -> L1 首页场地专题广场
  await loginWith('student1');
  await cdp.waitFor(`document.querySelectorAll('.venue-card').length >= 4`);
  results.push(await cdp.capturePng('02-venues-schedule.png'));

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true
  });
  await sleep(150);
  const venuesMobW = await cdp.evalJs('document.documentElement.scrollWidth');
  mobileChecks.push({ page: '02-venues', scrollWidth: venuesMobW, innerWidth: 390, noHorizontalOverflow: venuesMobW <= 390 });

  // 点击手机端右下角「我的」导航并校验页面渲染与零横向溢出
  await cdp.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('.mobile-bottom-nav button')).find(b => b.textContent.includes('我的'));
    if (!btn) throw new Error('Mobile profile button not found');
    btn.click();
  })()`);
  await cdp.waitFor(`document.body.innerText.includes('常用功能')`);
  const profileMobW = await cdp.evalJs('document.documentElement.scrollWidth');
  const profileCap = await cdp.capturePng('10-mobile-profile.png');
  profileCap.viewport = '390x844';
  profileCap.noHorizontalOverflow = profileMobW <= 390;
  mobileChecks.push({ page: '10-mobile-profile', scrollWidth: profileMobW, innerWidth: 390, noHorizontalOverflow: profileMobW <= 390 });
  results.push(profileCap);

  // 点击左下角「首页」回到场馆列表
  await cdp.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('.mobile-bottom-nav button')).find(b => b.textContent.includes('首页'));
    if (!btn) throw new Error('Mobile home button not found');
    btn.click();
  })()`);
  await cdp.waitFor(`document.querySelectorAll('.venue-card').length >= 4`);

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1366, height: 768, deviceScaleFactor: 2, mobile: false
  });
  await sleep(150);

  // 2B. 点击进入第一个场地 L2 详情子页面，检查 390x844 手机端自适应时段网格并截手机端核验图
  await cdp.evalJs(`document.querySelector('.venue-card').click()`);
  await cdp.waitFor(`document.querySelectorAll('.slot-grid .slot-tile').length >= 14`);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  await sleep(300);
  const mobileScrollW = await cdp.evalJs('document.documentElement.scrollWidth');
  const mobileCap = await cdp.capturePng('09-mobile-detail.png');
  mobileCap.viewport = '390x844';
  mobileCap.noHorizontalOverflow = mobileScrollW <= 390;

  // 恢复 1366x768 桌面视口
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1366,
    height: 768,
    deviceScaleFactor: 2,
    mobile: false
  });
  await sleep(250);

  // 3. 从 L2 详情子页点击进入 L3 预约申请子页面 -> 提交冲突时段(day+2 10:00-12:00 V101)触发 FR12 推荐面板
  await cdp.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('进入填写预约申请'));
    if (!btn) throw new Error('Enter booking button not found');
    btn.click();
  })()`);
  await cdp.waitFor(`document.querySelector('form') !== null && document.body.innerText.includes('返回场地详情')`);
  const day2 = addBeijingDays(getBeijingDateStr(nowMs), 2);
  await cdp.evalJs(`(() => {
    const setReactVal = (el, val) => {
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const inputs = Array.from(document.querySelectorAll('form input'));
    const selects = Array.from(document.querySelectorAll('form select'));
    setReactVal(selects[0], '1');
    setReactVal(inputs.find(i => i.placeholder.includes('计算机')), '开源技术创新社');
    setReactVal(inputs.find(i => i.type === 'number'), '30');
    setReactVal(inputs.find(i => i.placeholder.includes('春季')), '开源操作系统体验沙龙');
    setReactVal(inputs.find(i => i.type === 'date'), ${JSON.stringify(day2)});
    setReactVal(selects[1], '10:00');
    setReactVal(selects[2], '12:00');
  })()`);
  await sleep(150);
  await cdp.evalJs(`document.querySelector('form button[type="submit"]').click()`);
  await cdp.waitFor(`document.body.innerText.includes('冲突时段推荐')`);
  results.push(await cdp.capturePng('03-booking-recommendations.png'));
  results.push(mobileCap);

  // 4. 我的预约 + 展开第一条详情时间线
  await clickNav('我的预约');
  await cdp.waitFor(`document.querySelectorAll('table tbody tr').length >= 1`);
  await cdp.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === '详情');
    if (btn) btn.click();
  })()`);
  await cdp.waitFor(`document.body.innerText.includes('状态流转追踪')`);
  results.push(await cdp.capturePng('04-my-reservations.png'));

  // 5. 切换 admin_a -> 审批工作台
  await logout();
  await loginWith('admin_a');
  await clickNav('审批工作台');
  await cdp.waitFor(`document.body.innerText.includes('审批工作台') && document.querySelectorAll('table tbody tr').length >= 1`);
  results.push(await cdp.capturePng('05-approvals.png'));

  // 6. 场地维护页
  await clickNav('场地维护');
  await cdp.waitFor(`document.body.innerText.includes('开放时段规则配置')`);
  results.push(await cdp.capturePng('06-venue-manage.png'));

  // 7. 签到与统计 -> 统计标签页
  await clickNav('签到与统计');
  await cdp.waitFor(`document.body.innerText.includes('场地使用统计与导出')`);
  await cdp.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('.tab-btn')).find(b => b.textContent.includes('场地使用统计'));
    if (btn) btn.click();
  })()`);
  await cdp.waitFor(`document.body.innerText.includes('综合预约占用率')`);
  results.push(await cdp.capturePng('07-checkin-stats.png'));

  // 8. 切换 sysadmin -> 系统管理 + 审计日志
  await logout();
  await loginWith('sysadmin');
  await clickNav('系统管理');
  await cdp.waitFor(`document.body.innerText.includes('审计日志')`);
  await cdp.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('.tab-btn')).find(b => b.textContent.includes('审计日志'));
    if (btn) btn.click();
  })()`);
  await cdp.waitFor(`document.body.innerText.includes('SYSTEM_SEED') || document.body.innerText.includes('AUTH_LOGIN')`);
  results.push(await cdp.capturePng('08-admin-audit.png'));

  const allNoOverflow = results.every((r) => r.noHorizontalOverflow) && mobileChecks.every((m) => m.noHorizontalOverflow);
  const summary = {
    capturedAt: new Date().toISOString(),
    chromeProduct: versionInfo.Product,
    userAgent: versionInfo['User-Agent'],
    viewport: '1366x768',
    pages: results,
    mobileChecks,
    consoleErrors: cdp.consoleErrors,
    pageErrors: cdp.pageErrors,
    allNoHorizontalOverflow: allNoOverflow
  };
  fs.writeFileSync(path.join(OUT_DIR, 'browser-check.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log('Browser screenshots summary:', JSON.stringify(summary, null, 2));

  cdp.close();
  chrome.kill('SIGKILL');
  await sleep(300);
  server.closeAllConnections?.();
  server.close();
  db.close();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore late file lock
  }
  for (const s of ['', '-wal', '-shm']) {
    if (fs.existsSync(tempDbPath + s)) fs.unlinkSync(tempDbPath + s);
  }
  if (!allNoOverflow || cdp.consoleErrors.length > 0 || cdp.pageErrors.length > 0) {
    throw new Error('Browser check failed: overflow or runtime errors detected');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
