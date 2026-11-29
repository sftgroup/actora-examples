// e2e/scripts/studio-flow.cjs — Agent 开发者全流程（注入私钥钱包）
//
// 走完 /studio 五步：basics → skills → encrypt → publish（上链）→ 上架市场 → test / user/agents。
// 复用 lib/provider.cjs 的 window.ethereum 注入 + 本地签名广播。
//
//   SITE=https://actora.codes node scripts/studio-flow.cjs
//
// 前置：TEST_WALLET_PK 对应地址在 TEST_CHAIN_ID 上有 gas（链上 register 为 nonpayable，零注册费）。
'use strict';
const { chromium } = require('playwright-core');
const { ethers } = require('ethers');
const p = require('../lib/provider.cjs');
const fs = require('fs');
const path = require('path');

const SITE = process.env.SITE_OVERRIDE || 'https://actora.codes';
const CHAIN = process.env.CHAIN || 'bsc';
const LISTING_ENDPOINT = process.env.LISTING_ENDPOINT || 'https://actora.codes/mcp';
const SHOTS = process.env.SHOTS_DIR || path.join(__dirname, '..', 'shots');
const AGENT_NAME = process.env.AGENT_NAME || `E2E Studio Bot ${Date.now().toString().slice(-5)}`;
const AGENT_DESC = '自动化验收用 Agent：验证 Studio 五步发布、链上注册与市场上架闭环。';
const AGENT_PROMPT = 'You are an automated acceptance-test agent. Reply briefly and politely.';
const PRICE = process.env.AGENT_PRICE || '0.001';

const out = { site: SITE, wallet: p.config.account, chain: CHAIN, agentName: AGENT_NAME, steps: [], txHash: null, agentId: null, listing: null };
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `studio-${name}.png`), fullPage: true }).catch(() => {});

const txt = async (page) => (await page.locator('body').innerText().catch(() => '')) || '';
const has = async (page, s) => (await txt(page)).includes(s);

async function waitText(page, s, timeout = 20000) {
  try {
    await page.waitForFunction((needle) => document.body.innerText.includes(needle), s, { timeout });
    return true;
  } catch { return false; }
}

async function clickBtn(page, re, timeout = 20000) {
  const el = page.getByRole('button', { name: re }).first();
  await el.waitFor({ timeout });
  await el.click();
  return true;
}

async function step(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    out.steps.push({ name, ok: true, detail: detail || null, ms: Date.now() - started });
    console.log(`✅ ${name}${detail ? ' — ' + detail : ''}`);
    return true;
  } catch (e) {
    out.steps.push({ name, ok: false, error: e.message, ms: Date.now() - started });
    console.log(`❌ ${name} — ${e.message}`);
    return false;
  }
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({
    headless: process.env.HEADFUL !== '1',
    executablePath: p.config.chrome || undefined,
  });
  const context = await p.makeContext(browser, { width: 1440, height: 1000 });
  await context.addInitScript(() => { try { localStorage.setItem('i18nextLng', 'zh-CN'); } catch {} });

  const page = await context.newPage();
  const harness = p.attachHarness(page);
  page.on('response', async (res) => {
    const u = res.url();
    if (/\/api\/v1\/agent-listings\//.test(u)) out.listing = { ...(out.listing || {}), status: res.status(), url: u };
    if (/\/api\/v1\/agents\/payload-keys/.test(u)) out.listing = { ...(out.listing || {}), payloadKeyStatus: res.status() };
  });

  let ok = true;
  const stop = () => { ok = false; };

  await page.goto(`${SITE}/studio/basics`, { waitUntil: 'domcontentloaded' });
  if (!(await p.connectWalletFirst(page, '登录'))) stop();

  await step('Step1 basics 表单', async () => {
    await page.locator('.glass-card input').first().fill(AGENT_NAME);
    const tas = page.locator('.glass-card textarea');
    await tas.nth(0).fill(AGENT_DESC);
    await tas.nth(1).fill(AGENT_PROMPT);
    await page.getByRole('button', { name: 'Data Analysis' }).first().click();
    await page.locator('.glass-card select').first().selectOption('data-analysis');
    await shot(page, '1-basics');
    return AGENT_NAME;
  });

  await step('Step1 → Step2', async () => {
    await clickBtn(page, /^(下一步|Next)$/);
    await page.waitForURL(/\/studio\/skills/, { timeout: 15000 });
    return page.url();
  });

  await step('Step2 skills 表单', async () => {
    await clickBtn(page, /新增技能|Add Skill/);
    const inputs = page.locator('.glass-card input');
    await inputs.nth(0).fill('quick_summary');
    await inputs.nth(1).fill('对给定文本生成三行摘要');
    await inputs.nth(2).fill('https://actora.codes/mcp');
    await shot(page, '2-skills');
    return '1 skill';
  });

  await step('Step2 → Step3', async () => {
    await clickBtn(page, /^(下一步|Next)$/);
    await page.waitForURL(/\/studio\/encrypt/, { timeout: 15000 });
    return page.url();
  });

  await step('Step3 encrypt/定价/端点', async () => {
    await clickBtn(page, /按次付费|Per-Use/);
    const inputs = page.locator('.glass-card input');
    await inputs.nth(0).fill(PRICE);
    await inputs.nth(1).fill(LISTING_ENDPOINT);
    await clickBtn(page, /^MCP$/);
    await page.waitForTimeout(500);
    const proto = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const pick = (label) => {
        const b = btns.find((x) => (x.textContent || '').trim() === label);
        return b ? { cls: b.className, active: b.className.includes('bg-accent-purple/15') } : null;
      };
      return { a2a: pick('A2A'), mcp: pick('MCP') };
    });
    console.log('    protocol state:', JSON.stringify(proto));
    await shot(page, '3-encrypt');
    return `per-use ${PRICE} · ${LISTING_ENDPOINT} · protocol=${proto.mcp?.active ? 'mcp' : 'a2a'}`;
  });

  await step('Step3 → Step4', async () => {
    await clickBtn(page, /^(下一步|Next)$/);
    try {
      await page.waitForURL(/\/studio\/publish/, { timeout: 15000 });
    } catch {
      // 表单校验拦截（例如按次价 < $0.01）时不会跳转，留下错误文案作为证据。
      await shot(page, '3-blocked');
      const body = await txt(page);
      const err = body.match(/至少[^\n]{0,60}|at least[^\n]{0,60}|上限[^\n]{0,60}/);
      throw new Error('未进入 Review 页：' + (err ? err[0] : '（未见错误文案）'));
    }
    await shot(page, '4-review');
    return page.url();
  });

  if (process.env.DRY_RUN === '1') {
    console.log('\n[DRY_RUN] 停在 Review 页，未发交易');
    fs.writeFileSync(path.join(SHOTS, 'studio-flow-result.json'), JSON.stringify(out, null, 2));
    p.jsErrorCheck('页面无 JS 报错', harness);
    await context.close(); await browser.close();
    process.exit(ok ? 0 : 1);
  }

  await step('Step4 首次点击发布（触发登录签名）', async () => {
    await clickBtn(page, /发布代理至链上|Publish Agent On-Chain/);
    const signDone = await waitText(page, '签名完成', 40000);
    await shot(page, '4-sign');
    // 首次登录会强制弹出「你的 API 密钥已生成」弹窗（gateway 只回传一次明文 Key），
    // 不关掉会挡住发布按钮。这也是首次发布要「点两次」的原因之一。
    if (await page.locator('[role="dialog"]').count()) {
      await shot(page, '4-apikey-modal');
      await clickBtn(page, /我已保存|I have saved it/, 5000).catch(() => {});
      await page.waitForTimeout(500);
    }
    if (!signDone) throw new Error('未出现「签名完成，请再次点击发布」');
    return 'personal_sign 完成 + 关闭 API Key 弹窗';
  });

  await step('Step4 第二次点击发布（上链）', async () => {
    await clickBtn(page, /发布代理至链上|Publish Agent On-Chain/);
    const published = await waitText(page, '代理已发布', 180000);
    if (!published) {
      await shot(page, '4-publish-failed');
      const body = await txt(page);
      const err = body.match(/签名完成[\s\S]{0,80}|发布失败[\s\S]{0,120}|error[\s\S]{0,120}/i);
      throw new Error('发布未成功：' + (err ? err[0].replace(/\s+/g, ' ').slice(0, 160) : body.slice(0, 200).replace(/\s+/g, ' ')));
    }
    // 等 agentId 解析完成（Agent #<id> · bsc）
    await waitText(page, 'Agent #', 60000);
    const body = await txt(page);
    const m = body.match(/Agent #(\d+)\s*·\s*(\w+)/);
    if (m) { out.agentId = Number(m[1]); }
    const link = await page.locator('a[href*="explorer"], a[href*="bscscan"], a[href*="etherscan"], a[href*="basescan"]').first().getAttribute('href').catch(() => null);
    if (link) { const h = link.match(/0x[0-9a-fA-F]{64}/); if (h) out.txHash = h[0]; }
    await shot(page, '4-published');
    if (!out.agentId) throw new Error('已发布但未解析出 agentId');
    return `agentId=${out.agentId} tx=${out.txHash || '—'}`;
  });

  if (out.agentId) {
    await step('上架市场（含 NOT_CLAIMED 签名认领）', async () => {
      // 未配置默认 LLM Key 时的二次确认弹窗 → 仍要上架
      await clickBtn(page, /上架到市场|List on marketplace/);
      await page.waitForTimeout(2500);
      const stillMissing = await has(page, '仍要上架');
      if (stillMissing) {
        await shot(page, '5-key-modal');
        await clickBtn(page, /仍要上架|List anyway/);
      }
      const live = await waitText(page, '已上架', 60000);
      const failed = await has(page, '探活失败');
      await shot(page, '5-listing');
      if (live) return '已上架，探活通过';
      if (failed) throw new Error('探活失败（PROBE_FAILED）');
      const body = await txt(page);
      const err = body.match(/上架失败[\s\S]{0,120}|NOT_CLAIMED|HTTP_\d+/);
      throw new Error(err ? err[0].replace(/\s+/g, ' ').slice(0, 160) : '未出现上架结果');
    });

    await step('打开 /studio/test', async () => {
      await page.goto(`${SITE}/studio/test?chain=${CHAIN}&agentId=${out.agentId}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
      await shot(page, '6-test');
      return page.url();
    });
  }

  await step('/user/agents 自有 Agent 列表', async () => {
    await page.goto(`${SITE}/user/agents`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    await shot(page, '7-user-agents');
    const body = await txt(page);
    return body.includes(AGENT_NAME) ? '列表已出现新 Agent' : '列表未出现新 Agent（需核对索引/白名单）';
  });

  await step('/marketplace 市场列表', async () => {
    await page.goto(`${SITE}/marketplace`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    await shot(page, '8-marketplace');
    const body = await txt(page);
    return body.includes(AGENT_NAME) ? '市场已出现' : '市场未出现（可能按索引/白名单过滤）';
  });

  if (out.txHash) {
    await step('链上回执 + 元数据核对', async () => {
      const receipt = await p.rpc('eth_getTransactionReceipt', [out.txHash]);
      if (!receipt) throw new Error('receipt 为空');
      const registry = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
      const iface = new ethers.Interface([
        'function getMetadata(uint256 agentId, string metadataKey) view returns (bytes)',
      ]);
      const read = async (key) => {
        const data = iface.encodeFunctionData('getMetadata', [BigInt(out.agentId), key]);
        const raw = await p.rpc('eth_call', [{ to: registry, data }, 'latest']);
        const [bytes] = iface.decodeFunctionResult('getMetadata', raw);
        return String(bytes);
      };
      const nameBytes = await read('name');
      const utf8 = Buffer.from(String(nameBytes).slice(2), 'hex').toString('utf8');
      out.onchain = { status: receipt.status, gasUsed: Number(receipt.gasUsed), nameBytes, nameUtf8: utf8 };
      await shot(page, '9-final');
      return `status=${receipt.status} gas=${Number(receipt.gasUsed)} name(bytes→utf8)=${utf8.slice(0, 60)}`;
    });
  }

  // 第三方埋点 SDK 的网络失败与本流程无关，不计入页面 JS 报错。
  harness.consoleErrors = harness.consoleErrors.filter((e) => !/Analytics SDK/.test(e));
  p.jsErrorCheck('页面无 JS 报错', harness);
  fs.writeFileSync(path.join(SHOTS, 'studio-flow-result.json'), JSON.stringify(out, null, 2));
  console.log('\n===== RESULT =====');
  console.log(JSON.stringify(out, null, 2));
  await context.close();
  await browser.close();
  process.exit(ok && out.agentId ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
