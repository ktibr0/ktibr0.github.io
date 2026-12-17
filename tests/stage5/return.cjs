const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createRequire } = require('node:module');

let playwright;
try {
  playwright = require('playwright');
} catch {
  const modules = process.env.PLAYWRIGHT_MODULE_ROOT ||
    'C:/Users/alex_/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules';
  playwright = createRequire(path.join(modules, '_resolve.cjs'))('playwright');
}

const root = path.resolve(__dirname, '../..');
const output = path.join(root, '_work/stage5-return', new Date().toISOString().replaceAll(':', '-'));
fs.mkdirSync(output, { recursive: true });
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.css': 'text/css', '.csv': 'text/csv; charset=utf-8',
  '.wasm': 'application/wasm', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.json': 'application/json',
};
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  let file = path.resolve(root, '.' + decodeURIComponent(pathname));
  if (file !== root && !file.startsWith(root + path.sep)) return response.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (error, data) => {
    if (error) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    response.end(data);
  });
});

const results = [];
const paperGames = ['sudoku', 'nonogram', 'kakuro', 'hashi', 'skyscrapers', 'klondike', 'freecell'];
const card = (page, slug) => page.locator(
  `a[href$="${slug}/index.html"], a[href$="${slug}/"], a[href$="/${slug}.html"], a[href="${slug}.html"]`,
);
const back = page => page.getByRole('link', { name: '← В Игротеку', exact: true });
const rules = page => page.getByRole('button', { name: 'Правила', exact: true });
const unmarked = page => page.locator('.number:not(.delete):not(.circle)').first();

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
}

async function visibleInViewport(control, page) {
  await control.waitFor();
  const box = await control.boundingBox();
  const { width, height } = page.viewportSize();
  assert(box && box.x >= -1 && box.x + box.width <= width + 1 &&
    box.y >= -1 && box.y + box.height <= height + 1, 'Control is fully in the viewport');
}

async function follow(control, page, destination) {
  await visibleInViewport(control, page);
  await Promise.all([page.waitForURL(destination), control.click()]);
}

async function returnToCard(page, base, slug, saveImage, paper = false) {
  await saveImage('game');
  await follow(back(page), page, base + (paper ? '/papergames/index.html#' : '/#') + slug);
  const target = card(page, slug);
  await visibleInViewport(target, page);
  await target.click({ trial: true });
  await saveImage('catalog');
  return target;
}

async function selectMedium(page) {
  await page.getByRole('button', { name: /Средне/ }).click({timeout:15000});
  await page.locator('#puzzle button.cell').first().waitFor();
}

async function cryptogram(page) {
  const board = await page.locator('#puzzle button.cell').allTextContents();
  assert(board.length > 0, 'Cryptogram has letter cells');
  return {
    board,
    hints: await page.locator('#hint-count').textContent(),
    lives: await page.locator('#lives').innerHTML(),
  };
}

async function dialogChecks(page, saveImage, checkKeyboard) {
  const dialog = page.getByRole('dialog');
  await visibleInViewport(rules(page), page);
  const backBox = await back(page).boundingBox();
  const rulesBox = await rules(page).boundingBox();
  assert(backBox && rulesBox && backBox.x + backBox.width <= rulesBox.x &&
    Math.abs(backBox.y - rulesBox.y) < Math.max(backBox.height, rulesBox.height),
  'Rules button is to the right of the return link');
  await rules(page).click();
  await dialog.waitFor();
  await saveImage('rules');
  if (checkKeyboard) await checkKeyboard();
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await rules(page).click();
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}

async function scenarios(run, base) {
  if (!process.env.BASE_URL) await run('cryptographer-loading', async (page) => {
    let release;
    const loading = new Promise(resolve => { release = resolve; });
    await page.route('**/cryptographer/app.js', async route => {
      await loading;
      await route.continue();
    });
    try {
      await page.goto(base + '/cryptographer/', {waitUntil:'commit'});
      await page.locator('#loading-state').waitFor();
      assert.equal(await page.locator('[data-level]:disabled').count(), 3, 'no dead clicks before game startup');
    } finally { release(); }
    await selectMedium(page);
  });

  await run('cryptographer-selection', async (page, image) => {
    await page.goto(base + '/');
    await card(page, 'cryptographer').click();
    await page.getByRole('button', { name: /Средне/ }).waitFor();
    await returnToCard(page, base, 'cryptographer', image);
  });

  await run('cryptographer-party', async (page, image) => {
    await page.goto(base + '/');
    await card(page, 'cryptographer').click();
    await selectMedium(page);
    const original = await cryptogram(page);
    const cells = page.locator('button.cell:not(.open)');
    await cells.first().click();
    await page.locator('#hint-btn').click();
    const progress = await cryptogram(page);
    assert.notDeepEqual(progress, original);
    const returnCard = await returnToCard(page, base, 'cryptographer', image);
    await returnCard.click();
    await page.waitForFunction(() => window.cryptographer?.getState()?.tokens?.length);
    const resume = page.getByRole('button', { name: 'Продолжить игру', exact: true });
    if (await resume.isVisible()) await resume.click();
    await page.locator('#hint-btn').waitFor();
    assert.deepEqual(await cryptogram(page), progress);
  });

  for (const result of ['win','lose']) {
    await run('cryptographer-' + result, async (page, image) => {
      await page.route('**/quotes.csv*', r => r.fulfill({
        contentType: 'text/csv; charset=utf-8', body: 'id,text,author,category\nshort,АА ББ,Автор,Тест\n',
      }));
      await page.goto(base + '/cryptographer/');
      await selectMedium(page);
      for (let turn = 0; turn < 4; turn++) {
        const state = await page.evaluate(() => window.cryptographer.getState());
        if (state.done) break;
        const letter = state.tokens.find(t => t.id === state.selectedId).char;
        const key = result === 'win' ? letter : letter === 'А' ? 'Б' : 'А';
        await page.locator('.kb-key[data-key="' + key + '"]').click();
        await page.waitForFunction(() => window.cryptographer.getState().done ||
          !!document.querySelector('.cell.selected:not(:disabled)'));
      }
      const overlay = page.locator('#' + result + '-overlay');
      await overlay.waitFor();
      await image('result');
      const link = overlay.getByRole('link', {name:'← В Игротеку'});
      assert(await link.isVisible(), 'return is available after ' + result);
      await follow(link, page, base + '/#cryptographer');
    });
  }

  await run('cryptographer-rules', async (page, image) => {
    await page.goto(base + '/');
    await card(page, 'cryptographer').click();
    await selectMedium(page);
    await page.locator('button.cell:not(.open)').first().click();
    const progress = await cryptogram(page);
    await dialogChecks(page, image, async () => {
      // Playwright's physical keyboard map is US-only. Deliver a Cyrillic keydown
      // with the key/code pair produced by the Russian keyboard layout.
      const keyEvent = await page.evaluate(() => {
        const { tokens, selectedId } = window.cryptographer.getState();
        const key = tokens.find(token => token.id === selectedId).char.toLowerCase();
        const keys = 'йцукенгшщзхъфывапролджэячсмитьбюё';
        const codes = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI',
          'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'KeyA', 'KeyS', 'KeyD', 'KeyF',
          'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'KeyZ', 'KeyX',
          'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Backquote'];
        const event = { key, code: codes[keys.indexOf(key)], bubbles: true, cancelable: true };
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', event));
        return event;
      });
      assert.deepEqual(await cryptogram(page), progress);
      assert(keyEvent.code, 'Russian key maps to a physical key');
    });
    assert.deepEqual(await cryptogram(page), progress);
  });

  await run('sumplete-progress', async (page, image) => {
    await page.goto(base + '/');
    await card(page, 'sumplete').click();
    const index = await unmarked(page).getAttribute('data-index');
    const cell = page.locator(`.number[data-index="${index}"]`);
    await cell.click();
    assert.match(await cell.getAttribute('class'), /\bdelete\b/);
    const progress = await page.evaluate(() => window.sumplete.getState());
    const returnCard = await returnToCard(page, base, 'sumplete', image);
    await returnCard.click();
    await cell.waitFor();
    assert.match(await cell.getAttribute('class'), /\bdelete\b/);
    assert.deepEqual(await page.evaluate(() => window.sumplete.getState()), progress);
  });

  await run('sumplete-rules', async (page, image) => {
    await page.goto(base + '/');
    await card(page, 'sumplete').click();
    const index = await unmarked(page).getAttribute('data-index');
    const cell = page.locator(`.number[data-index="${index}"]`);
    await cell.click();
    assert.match(await cell.getAttribute('class'), /\bdelete\b/);
    const progress = await page.evaluate(() => window.sumplete.getState());
    await dialogChecks(page, image);
    assert.deepEqual(await page.evaluate(() => window.sumplete.getState()), progress);
  });

  await run('rsvp-return', async (page, image) => {
    await page.goto(base + '/');
    await card(page, 'rsvp').click();
    await dialogChecks(page, image);
    await returnToCard(page, base, 'rsvp', image);
  });

  for (const slug of paperGames) {
    await run(slug, async (page, image) => {
      await page.goto(base + '/');
      await card(page, slug).click();
      await page.waitForURL(base + '/papergames/' + slug + '.html');
      await page.locator('html:not(.i18n-pending) .site-nav').waitFor();
      assert.equal(await page.getByRole('link', {name:'Правила', exact:true}).count(), 1, 'one complete rules link');
      await follow(page.getByRole('navigation').getByRole('link', { name: 'Правила', exact: true }), page,
        base + '/papergames/' + slug + '-rules.html');
      await page.locator('html:not(.i18n-pending) .site-nav').waitFor();
      await image('rules');
      await follow(page.getByRole('navigation').getByRole('link', { name: 'К игре', exact: true }), page,
        base + '/papergames/' + slug + '.html');
      await page.locator('html:not(.i18n-pending) .site-nav').waitFor();
      await returnToCard(page, base, slug, image, true);
    });
  }
}

async function main() {
  if (!process.env.BASE_URL) {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
  }
  const base = (process.env.BASE_URL || `http://127.0.0.1:${server.address().port}`).replace(/\/$/, '');
  const filter = new RegExp(process.env.TEST_FILTER || '');
  for (const engine of (process.env.TEST_ENGINES || 'chromium,webkit').split(',')) {
    const executablePath = process.env['PLAYWRIGHT_' + engine.toUpperCase() + '_EXECUTABLE'];
    const browser = await playwright[engine].launch({ headless: true, executablePath });
    try {
      for (const viewport of [{ width: 360, height: 800 }, { width: 1024, height: 768 }]) {
        await scenarios(async (scenario, test) => {
          const name = `${engine}-${viewport.width}x${viewport.height}-${scenario}`;
          if (!filter.test(name)) return;
          const context = await browser.newContext({ viewport, locale: 'ru-RU' });
          const page = await context.newPage();
          page.setDefaultTimeout(4500);
          page.setDefaultNavigationTimeout(12000);
          try {
            await test(page, suffix => screenshot(page, name + '-' + suffix));
            results.push({ name, pass: true });
            console.log('PASS ' + name);
          } catch (error) {
            results.push({ name, pass: false, error: error.stack, url: page.url() });
            console.error('FAIL ' + name + ' ' + error.message);
            await screenshot(page, name + '-failed').catch(() => {});
          } finally {
            await context.close();
          }
        }, base);
      }
    } finally {
      await browser.close();
    }
  }
  assert(results.length, 'At least one scenario ran');
  if (results.some(result => !result.pass)) process.exitCode = 1;
}

main().catch(error => {
  results.push({ pass: false, error: error.stack });
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  if (server.listening) server.close();
});
