const { chromium } = require('node:module').createRequire(require.resolve('@playwright/test'))(
  'playwright',
);
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({
    executablePath:
      process.env.SJ_CHROME ||
      (process.platform === 'win32'
        ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
        : undefined),
    headless: true,
    args: ['--mute-audio'],
  });
  const base = process.env.SJ_URL || 'http://127.0.0.1:3000';
  assert(
    ['127.0.0.1', 'localhost'].includes(new URL(base).hostname),
    'This fixture harness only runs on localhost',
  );
  const phase = process.env.SJ_PHASE || 'review';
  const failed = [];
  let passes = 0;
  const appRoutes = [
    '/',
    '/classic',
    '/poets',
    '/poems',
    '/plaza',
    '/map',
    '/classrooms',
    '/reading',
    '/reading/lushan',
    '/reading/tengwangge',
    '/mine',
    '/feihualing',
    '/paper-window',
  ];
  async function check(label, f) {
    try {
      await f();
      passes++;
      console.log('PASS', label);
    } catch (e) {
      failed.push(label);
      console.log('FAIL', label, e.message.split('\n')[0]);
    }
  }
  for (const width of [1440, 390, 320]) {
    const ctx = await browser.newContext({
      viewport: { width, height: width > 500 ? 900 : 844 },
      locale: 'zh-CN',
      userAgent:
        width < 500
          ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Mobile Safari/537.36'
          : undefined,
      isMobile: width < 500,
      hasTouch: width < 500,
      reducedMotion: 'reduce',
    });
    const p = await ctx.newPage();
    const pageErrors = [];
    p.on('pageerror', (e) => pageErrors.push(e.message));
    for (const path of appRoutes)
      await check(width + ' ' + path, async () => {
        pageErrors.length = 0;
        const res = await p.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 50000 });
        assert.equal(res.status(), 200);
        await p
          .locator(path === '/classic' ? '[data-testid="home-page"]' : 'main, [role=main]')
          .first()
          .waitFor({ state: 'visible', timeout: 8000 });
        await p.evaluate(() => document.fonts.ready);
        const state = await p.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          view: innerWidth,
          title: document.title,
        }));
        assert(state.overflow < 4, 'horizontal overflow ' + JSON.stringify(state));
        assert.equal(state.view, width, 'missing mobile viewport meta');
        assert.equal(pageErrors.length, 0, pageErrors.join('; '));
        if (
          (width === 390 || width === 1440) &&
          ['/', '/poets', '/plaza', '/reading/lushan', '/feihualing'].includes(path)
        )
          await p.screenshot({
            path:
              require('node:path').join(__dirname, '../../local-data/sj-') +
              '' +
              phase +
              '-' +
              width +
              '-' +
              (path === '/' ? 'home' : path.slice(1).replaceAll('/', '-')) +
              '.png',
            timeout: 10000,
          });
      });
    if (width !== 320) {
      await check(width + ' reading expand and answer', async () => {
        await p.goto(base + '/reading/lushan');
        await p.getByText('日照香炉生紫烟，', { exact: true }).click();
        await p.getByText('香炉指香炉峰。', { exact: false }).waitFor();
        await p.getByText('查看提示', { exact: true }).click();
        await p.getByText('这一个字既写出', { exact: false }).waitFor();
      });
    }
    if (width !== 320) {
      await check(width + ' reading → map → reading and corpus', async () => {
        await p.goto(base + '/reading/lushan');
        let geoPosts = 0;
        const count = (req) => {
          if (req.method() === 'POST' && req.url().endsWith('/api/poetry/geography')) geoPosts++;
        };
        p.on('request', count);
        await p.getByRole('link', { name: /在舆图寻庐山/ }).click();
        await p.waitForURL(/\/map\?/);
        await p.getByRole('heading', { name: '诗境舆图' }).waitFor();
        await p.getByText('庐山 · 香炉峰', { exact: true }).first().waitFor();
        assert.equal(geoPosts, 0, 'curated deep link should not invoke geography generation');
        await p.getByRole('link', { name: '返回导读' }).click();
        await p.waitForURL('**/reading/lushan');
        await p.getByRole('heading', { name: '望庐山瀑布', exact: true }).waitFor();
        await p.getByRole('link', { name: /在诗库查原诗/ }).click();
        await p.waitForURL(/\/poems\?/);
        assert.equal(new URL(p.url()).searchParams.get('q'), '望庐山瀑布');
        p.off('request', count);
      });
      await check(width + ' duck hint / success', async () => {
        await p.goto(base + '/reading/tengwangge');
        await p.getByRole('button', { name: '阁楼', exact: true }).click();
        await p.getByText('再找找，留意', { exact: false }).waitFor();
        await p.getByRole('button', { name: '飞鸟', exact: true }).click();
        await p.getByText('找到了。孤鹜', { exact: false }).waitFor();
      });
      await check(width + ' feihualing invalid custom / start / hint / pass', async () => {
        await p.goto(base + '/feihualing');
        await p.getByLabel('自选令字').fill('moon');
        await p.getByRole('button', { name: '开令', exact: true }).click();
        await p.getByText('请输入一个汉字作为令字。').waitFor();
        await p.getByRole('button', { name: '开「月」字令' }).click();
        await p.getByRole('textbox', { name: '输入诗句' }).waitFor();
        await p.getByRole('button', { name: '提示出处' }).click();
        await p.getByRole('button', { name: '再提示字句' }).waitFor();
        await p.getByRole('button', { name: '跳过', exact: true }).click();
        await p.getByRole('button', { name: '提示出处' }).waitFor();
      });
    }
    if (width !== 320)
      await check(width + ' local recitation stops and resumes', async () => {
        await p.goto(base + '/reading/lushan');
        await p.getByRole('button', { name: '听本地短句', exact: true }).click();
        await p.getByRole('button', { name: '暂停朗读', exact: true }).click();
        const speaker = p.locator('article audio');
        const stopped = await speaker.evaluate((a) => a.paused);
        assert.equal(stopped, true);
        await p.getByRole('button', { name: '继续朗读', exact: true }).click();
        await p.getByRole('button', { name: '暂停朗读', exact: true }).waitFor();
        assert.equal(await speaker.evaluate((a) => a.paused), false);
      });
    if (width === 1440 && process.argv.includes('--sample'))
      await check('isolated guest sample classroom opens', async () => {
        await p.goto(base + '/classrooms');
        const response = p.waitForResponse(
          (r) =>
            r.url().endsWith('/api/poetry/sample-classroom') && r.request().method() === 'POST',
        );
        await p.getByRole('button', { name: /先读《枫桥夜泊》/ }).click();
        assert((await response).ok(), 'sample creation failed');
        await p.waitForURL(/\/classroom\//, { timeout: 45000 });
        await p.getByText('枫桥夜泊', { exact: false }).first().waitFor({ timeout: 40000 });
      });
    if (width === 1440)
      await check('map slow request cannot overwrite itinerary', async () => {
        await p.goto(base + '/map');
        const fake = '慢请求不应出现在诗人行迹中';
        let release, entered;
        const pending = new Promise((r) => (release = r)),
          observed = new Promise((r) => (entered = r));
        await p.route('**/api/poetry/geography', async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          entered();
          await pending;
          await route.fulfill({ status: 502, json: { error: fake } }).catch(() => {});
        });
        try {
          await p.getByRole('textbox', { name: '输入诗句或诗名查找地理' }).fill('小舟从此逝');
          await p.getByRole('button', { name: '寻迹定位' }).click();
          await Promise.race([
            observed,
            new Promise((_, r) => setTimeout(() => r(Error('no request')), 5000)),
          ]);
          const tab = p.getByRole('tab', { name: '诗人行迹' });
          await tab.click();
          release();
          await p.waitForTimeout(400);
          assert.equal(await tab.getAttribute('aria-selected'), 'true');
          assert.equal(await p.getByText(fake, { exact: true }).count(), 0);
        } finally {
          release();
          await p.unroute('**/api/poetry/geography');
        }
      });
    for (const [slug, fragment] of [
      ['lushan', '日照香炉生紫烟'],
      ['rumengling', '昨夜雨疏风骤'],
      ['tengwangge', '落霞与孤鹜齐飞'],
    ]) {
      await check(width + ' guide / original / back: ' + slug, async () => {
        await p.goto(base + '/reading/' + slug, { waitUntil: 'domcontentloaded' });
        await p.getByRole('link', { name: /读馆藏原文/ }).click();
        await p.waitForURL(/\/poems\/cp-[a-f0-9]{24}/);
        await p.locator('#poem-body').getByText(fragment, { exact: false }).first().waitFor();
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3),
          false,
          'original text overflows',
        );
        await p
          .getByRole('link', { name: /返回导读/ })
          .first()
          .click();
        await p.waitForURL('**/reading/' + slug);
      });
    }
    if (width === 390) {
      await check('biography / map / filters survive', async () => {
        const source =
          '/poets/' +
          encodeURIComponent('李白') +
          '?' +
          new URLSearchParams({
            dynasty: '唐',
            q: '明月',
            page: '2',
            catalog: '/poets?mode=works&page=2',
          });
        await p.goto(base + source);
        await p.getByRole('link', { name: '行迹图', exact: true }).click();
        await p.waitForURL(/\/map\?/);
        await p.getByRole('link', { name: '返回诗人列传', exact: true }).first().click();
        await p.waitForURL(/\/poets\//);
        assert.equal(await p.getByRole('textbox', { name: '检索该诗人作品' }).inputValue(), '明月');
        const query = new URL(p.url()).searchParams;
        assert.equal(query.get('page'), '2');
        assert.equal(query.get('dynasty'), '唐');
        assert.equal(query.get('catalog'), '/poets?mode=works&page=2');
      });
      await check('unavailable geography deep-link restores retry control', async () => {
        const endpoint = '**/api/poetry/geography';
        let posts = 0;
        await p.route(endpoint, async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          posts++;
          await route.fulfill({ status: 502, json: { error: '模拟服务未响应' } }).catch(() => {});
        });
        try {
          await p.goto(base + '/map?q=' + encodeURIComponent('本地测试未命中诗句'));
          await p.getByText('模拟服务未响应', { exact: true }).first().waitFor();
          await p.getByRole('button', { name: '寻迹定位' }).click();
          await p.waitForFunction(() => document.body.innerText.includes('寻迹定位'));
          assert(posts >= 2, 'request cannot be retried');
        } finally {
          await p.unroute(endpoint);
        }
      });
    }
    await ctx.close();
  }
  await browser.close();
  console.log('SUMMARY', passes, failed.length, failed.join(','));
  process.exitCode = failed.length ? 1 : 0;
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
