// e2e/scripts/studio-validation.cjs — Studio 发布页校验 / 草稿持久化回归
//
// 覆盖：
//  1. 表单合法 → 发布页无阻断、按钮可用
//  2. 刷新发布页 → sessionStorage 恢复草稿，不被守卫踢回第 1 步
//  3. 回退改坏（技能名 / 价格 / 名称）→ 浏览器前进回发布页立即出现阻断提示 + 按钮禁用
//  4. 点「去对应步骤补齐」→ 目标步骤原地标红
//  5. 输入即清除该字段红字
//  6. 清空草稿 → 表单复位
//
//   SITE=https://actora.codes node scripts/studio-validation.cjs
'use strict';
const { chromium } = require('playwright-core');
const path = require('path');
const p = require('../lib/provider.cjs');

const SITE = process.env.SITE_OVERRIDE || process.env.SITE || 'https://actora.codes';
const SHOTS = process.env.SHOTS_DIR || path.join(__dirname, '..', 'shots');
const SEL = {
  name: 'input[placeholder="例如：DeFi 风险分析器"]',
  desc: 'textarea[placeholder="您的代理能做什么？为何订阅？"]',
  prompt: 'textarea[placeholder^="您是一个 DeFi 风险分析师"]',
  skillName: 'input[placeholder="技能名称（例如：get_balance）"]',
  price: 'input[placeholder="0.01"]',
};

(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({
    headless: process.env.HEADFUL !== '1',
    executablePath: p.config.chrome || undefined,
  });
  const context = await p.makeContext(browser, { width: 1440, height: 1500 });
  await context.addInitScript(() => { try { localStorage.setItem('i18nextLng', 'zh-CN'); } catch {} });
  const page = await context.newPage();
  const harness = p.attachHarness(page);

  const body = () => page.locator('body').innerText();
  const publishBtn = page.getByRole('button', { name: /发布代理至链上/ }).first();
  const goFix = page.getByRole('button', { name: /去对应步骤补齐/ }).first();
  const next = async () => { await page.getByRole('button', { name: /下一步/ }).first().click(); await page.waitForTimeout(1300); };
  const check = (name, ok, detail) => p.log(ok ? 'PASS' : 'FAIL', name, detail);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `studio-validation-${n}.png`), fullPage: true }).catch(() => {});

  await page.goto(`${SITE}/studio/basics`, { waitUntil: 'domcontentloaded' });
  await p.connectWalletFirst(page, 'Studio 校验回归');
  await page.waitForTimeout(1500);

  // ── 1. 正常走完四步 ────────────────────────────────────────────────
  await page.locator(SEL.name).fill('校验回归样例 Agent');
  await page.locator(SEL.desc).fill('用于回归发布页回退校验与草稿持久化的样例 Agent。');
  await page.locator(SEL.prompt).fill('你是一个用于回归校验的测试助手。');
  await page.locator('select').first().selectOption('coding');
  await next();                                        // → skills
  await page.getByRole('button', { name: /新增技能/ }).first().click();
  await page.locator(SEL.skillName).first().fill('get_balance');
  await next();                                        // → encrypt
  await page.locator(SEL.price).first().fill('1');
  await next();                                        // → publish
  const t1 = await body();
  check('1 合法表单进入发布页', page.url().includes('/studio/publish') && !/基本信息不完整|技能配置不完整|定价不合法/.test(t1), page.url());

  // ── 2. 刷新发布页：草稿恢复，不被踢回第 1 步 ───────────────────────
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const t2 = await body();
  check('2 刷新后草稿恢复', page.url().includes('/studio/publish') && /校验回归样例 Agent/.test(t2), page.url());

  // ── 3. 技能名清空 → 回发布页阻断 → 补齐标红 ────────────────────────
  await page.goBack(); await page.waitForTimeout(1000);  // encrypt
  await page.goBack(); await page.waitForTimeout(1000);  // skills
  await page.locator(SEL.skillName).first().fill('');
  await page.goForward(); await page.waitForTimeout(1300); // encrypt
  await page.goForward(); await page.waitForTimeout(1600); // publish
  check('3a 技能不完整被拦下', /技能配置不完整/.test(await body()) && (await publishBtn.isDisabled()), 'banner+disabled');
  await goFix.click(); await page.waitForTimeout(1400);
  check('3b 技能页字段标红', page.url().includes('/studio/skills') && /技能 1 名称不能为空/.test(await body()), page.url());
  await page.locator(SEL.skillName).first().fill('get_balance');
  await page.waitForTimeout(400);
  check('3c 输入后红字立即消失', !/技能 1 名称不能为空/.test(await body()), 'cleared');
  await shot('skills');

  // ── 4. 价格清空 → 下一步被拦 → 回发布页阻断 ───────────────────────
  await next();                                        // → encrypt
  await page.locator(SEL.price).first().fill('0');
  await next();                                        // 被 StepNav 拦住
  check('4a 定价页拦截并标红', page.url().includes('/studio/encrypt') && /价格必须大于 0/.test(await body()), page.url());
  await page.locator(SEL.price).first().fill('1');
  await page.waitForTimeout(400);
  check('4b 价格红字立即消失', !/价格必须大于 0/.test(await body()), 'cleared');
  await page.locator(SEL.price).first().fill('0');
  await page.goBack(); await page.waitForTimeout(1000);   // skills
  await page.goBack(); await page.waitForTimeout(1400);   // publish（原条目）
  check('4c 发布页定价阻断', /定价不合法/.test(await body()), 'banner');
  await goFix.click(); await page.waitForTimeout(1400);
  check('4d 定价页字段标红', page.url().includes('/studio/encrypt') && /价格必须大于 0/.test(await body()), page.url());
  await page.locator(SEL.price).first().fill('1');

  // ── 5. 名称清空 → 回发布页阻断（不再静默跳走）─────────────────────
  // 上面的 goFix 是 router.push，会截断前进栈；这里用直链重建一条确定的前进路径，
  // 不依赖历史条目数量（草稿会从 sessionStorage 自动恢复）。
  await page.goto(`${SITE}/studio/basics`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 3; i++) await next();               // basics→skills→encrypt→publish
  for (let i = 0; i < 3; i++) { await page.goBack(); await page.waitForTimeout(1000); } // → basics
  await page.locator(SEL.name).fill('');
  for (let i = 0; i < 3; i++) { await page.goForward(); await page.waitForTimeout(1400); }
  const t5 = await body();
  check('5a 名称清空仍留在发布页并阻断', page.url().includes('/studio/publish') && /基本信息不完整/.test(t5), page.url());
  await goFix.click(); await page.waitForTimeout(1400);
  check('5b 基本信息页字段标红', page.url().includes('/studio/basics') && /Agent 名称不能为空/.test(await body()), page.url());
  await shot('name');

  // ── 6. 清空草稿 → 表单复位 ────────────────────────────────────────
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /清空草稿/ }).first().click();
  await page.waitForTimeout(1200);
  check('6 清空草稿后表单为空', (await page.locator(SEL.name).inputValue()) === '', 'empty');

  p.jsErrorCheck('Studio 校验回归无 JS 错误', harness);
  await browser.close();
  p.summary(); // 内部按失败数设置退出码
})().catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(1); });
