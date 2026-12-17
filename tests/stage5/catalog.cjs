const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { output, games, serve, localFile, launch } = require('./browser.cjs');

const sizes = [[1024, 768], [1180, 820], [1024, 600], [412, 915], [360, 800]];
const rootPaths = games.map((game, i) => i >= 5 ? 'papergames/' + game + '.html' :
  game + (game === 'arcomage-hd' ? '/' : '/index.html'));

async function verify(page, origin, mirror, width, height, label) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + (mirror ? '/papergames/index.html' : '/'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: path.join(output, label + '.png'), fullPage: width < 500});
  const cards = page.locator('main a');
  assert.equal(await cards.count(), 12, 'catalog game count');
  const actual = await cards.evaluateAll(links => links.map(link => ({
    id: link.id || link.closest('[id]')?.id, href: link.getAttribute('href'),
    url: new URL(link.href).pathname, text: link.innerText.trim(),
  })));
  assert.deepEqual(actual.map(card => card.id), games, 'ordered game anchors');
  assert.deepEqual(actual.map(card => card.url), rootPaths.map(url => '/' + url), 'ordered destinations');
  if (mirror) {
    assert.ok(actual.every(card => !/^(?:\/|\w+:)/u.test(card.href)), 'relative mirror links');
  }
  assert.match(actual[3].text, /Jelly Battle/);
  const layout = await cards.evaluateAll(links => {
    const boxes = links.map(link => link.getBoundingClientRect());
    const overlaps = boxes.some((a, i) => boxes.slice(i + 1).some(b =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    return {
      width: document.documentElement.scrollWidth,
      fullyVisible: boxes.filter(b => b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth).length,
      minSide: Math.min(...boxes.map(b => Math.min(b.width, b.height))),
      overlap: overlaps,
      animated: links.some(link => getComputedStyle(link).animationName !== 'none'),
    };
  });
  assert.equal(layout.width, width, 'horizontal overflow');
  assert.ok(layout.minSide >= 44 && !layout.overlap, 'card size and spacing');
  assert.equal(layout.animated, false, 'catalog cards have no entrance animation');
  if (width === 1024 && height === 768) assert.equal(layout.fullyVisible, 12);
  if (width === 412) assert.ok(layout.fullyVisible >= 6);
  const focused = new Set();
  for (let tab = 0; tab < 30; tab += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active.matches('main a')) return null;
      const style = getComputedStyle(active);
      return {
        id: active.id || active.closest('[id]')?.id,
        outline: active.matches(':focus-visible') && style.outlineStyle !== 'none' &&
          parseFloat(style.outlineWidth) > 0 && style.outlineColor !== 'rgba(0, 0, 0, 0)',
      };
    });
    if (focus) {
      assert.ok(focus.outline, 'visible keyboard focus on ' + focus.id);
      focused.add(focus.id);
      if (focused.size === games.length) break;
    }
  }
  assert.deepEqual([...focused], games, 'all games tabbable in order');
  const summary = page.locator('header details summary').filter({hasText: /^\s*Без интернета\s*$/u});
  assert.equal(await summary.count(), 1);
  const details = summary.locator('..');
  assert.equal(await details.getAttribute('open'), null, 'offline details start closed');
  await summary.click();
  const save = details.getByRole('button', {name: /Сохранить/u});
  const status = details.getByRole('status');
  assert.ok(await save.isVisible() && await status.isVisible(), 'offline installation controls');
  await save.click();
  await page.waitForFunction(() => document.querySelector('header details [role="status"]')?.dataset.state === 'ready');
  assert.ok(await page.locator('footer a[href="https://github.com/YourChaosChris"]').count());
  assert.ok(await page.locator('footer a[href="https://github.com/YourChaosChris/PaperGames"]').count());
  const license = await page.locator('footer a[href$="credits.html"]').evaluate(link => new URL(link.href).pathname);
  assert.equal(license, '/papergames/credits.html');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS', label, layout);
}

async function run() {
  fs.mkdirSync(output, {recursive: true});
  const server = await serve(localFile);
  try {
    for (const engine of ['chromium', 'webkit']) {
      const browser = await launch(engine);
      try {
        for (const mirror of [false, true]) {
          for (const [width, height] of sizes) {
            const page = await browser.newPage({viewport: {width, height}});
            const label = [engine, mirror ? 'mirror' : 'root', width + 'x' + height].join('-');
            try {
              await verify(page, server.origin, mirror, width, height, label);
            } catch (error) {
              console.error('FAIL', label, error.message);
              process.exitCode = 1;
            } finally {
              await page.close();
            }
          }
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.stop();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
