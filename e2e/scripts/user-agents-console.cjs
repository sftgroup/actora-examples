// e2e/scripts/user-agents-console.cjs — 开发者控制台 / 链参数回归
//
// 覆盖：
//  A. Studio 发布网络徽标（钱包当前链 = 发布链）
//  B. /user/agents 深链自动加载（base / 1185330），且不出现 429
//  C. 中心化 Agent（central + 负 ID）能进控制台并加载收款 / 兜底卡片
//  D. 非法链参数 → InvalidChainNotice（不静默回退、不渲染表单）
//  E. /user/billing 收款卡片不再 429（authed GET 串行队列）
//
//   SITE=https://actora.codes CENTRAL_AGENT_ID=-5 node scripts/user-agents-console.cjs
'use strict';
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const p = require('../lib/provider.cjs');

const SITE = process.env.SITE_OVERRIDE || process.env.SITE || 'https://actora.codes';
const CHAIN_AGENT_ID = process.env.CHAIN_AGENT_ID || '1185330';
const CENTRAL_AGENT_ID = process.env.CENTRAL_AGENT_ID || '-5';
const SHOTS = process.env.SHOTS_DIR || path.join(__dirname, '..', 'shots');

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({
    headless: process.env.HEADFUL !== '1',
    executablePath: p.config.chrome || undefined,
  });
  const context = await p.makeContext(browser, { width: 1440, height: 1400 });
  await context.addInitScript(() => { try { localStorage.setItem('i18nextLng', 'zh-CN'); } catch {} });
  const page = await context.newPage();

  const rate429 = [];
  page.on('response', (res) => { if (res.status() === 429) rate429.push(res.url()); });

  const body = () => page.locator('body').innerText();
  const check = (name, ok, detail) => p.log(ok ? 'PASS' : 'FAIL', name, detail);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `console-${n}.png`), fullPage: true }).catch(() => {});

  // ── A. Studio 网络徽标 ────────────────────────────────────────────
  await page.goto(`${SITE}/studio/basics`, { waitUntil: 'domcontentloaded' });
  await p.connectWalletFirst(page, 'Studio 徽标');
  await page.waitForTimeout(1500);
  const a = await body();
  check('A 发布网络徽标', /发布网络/.test(a) && /BNB Smart Chain/.test(a), 'label+chain');

  // ── B. 链上 Agent 深链 + 429 ──────────────────────────────────────
  rate429.length = 0;
  await page.goto(`${SITE}/user/agents?chain=base&agentId=${CHAIN_AGENT_ID}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  const chainVal = await page.locator('select').first().inputValue();
  const idVal = await page.locator('input[placeholder]').first().inputValue();
  check('B 深链加载链上 Agent', chainVal === 'base' && idVal === CHAIN_AGENT_ID, `chain=${chainVal} id=${idVal}`);
  check('B 控制台无 429', rate429.length === 0, `429=${rate429.length}`);
  await shot('chain-agent');

  // ── C. 中心化 Agent（central + 负 ID）────────────────────────────
  await page.goto(`${SITE}/user/agents?chain=central&agentId=${CENTRAL_AGENT_ID}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  const cChain = await page.locator('select').first().inputValue();
  const cText = await body();
  check('C central 深链进入控制台', cChain === 'central', `chain=${cChain}`);
  check(
    'C 收款/兜底卡片可用',
    /收款|Payout/i.test(cText) && /平台.*兜底|Platform.*fallback/i.test(cText),
    'cards',
  );
  await shot('central-agent');

  // ── D. 非法链 → 终止态 ───────────────────────────────────────────
  await page.goto(`${SITE}/user/agents?chain=abc&agentId=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const d = await body();
  check('D 非法链渲染 InvalidChainNotice', /无效的链参数/.test(d) && /abc/.test(d), 'notice');
  check('D 不渲染 Agent 表单', (await page.locator('select').count()) === 0, `selects=${await page.locator('select').count()}`);
  await shot('invalid-chain');

  // ── E. billing 收款卡片 429 ─────────────────────────────────────
  rate429.length = 0;
  await page.goto(`${SITE}/user/billing`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(7000);
  check('E billing 无 429', rate429.length === 0, `429=${rate429.length}`);

  await browser.close();
  p.summary();
})().catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(1); });
