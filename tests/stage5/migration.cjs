const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { root, paperGames, serve, localFile, launch } = require('./browser.cjs');

const oldRef = '0a4e120';
const mirror = '/papergames/index.html';
const sentinel = '/neighbor-sentinel';
const neighbor = 'stage5-neighbor';
const nameOf = source => source.toString().match(/const CACHE_NAME = '([^']+)'/u)?.[1];

function baseline() {
  const options = {cwd: root, encoding: 'utf8'};
  const names = execFileSync('git', ['ls-tree', '-r', '--name-only', oldRef, '--',
    'index.html', 'library', 'papergames'], options).trim().split(/\r?\n/u);
  const known = new Set(names);
  const files = new Map();
  return file => {
    if (!known.has(file)) return undefined;
    if (!files.has(file)) files.set(file, execFileSync('git', ['show', oldRef + ':' + file], {cwd: root}));
    return files.get(file);
  };
}

async function save(page) {
  const button = page.locator('#library-offline-save');
  if (!await button.isVisible()) await page.locator('header details summary').click();
  await button.click();
  await page.waitForFunction(() => document.getElementById('library-offline-status')?.dataset.state === 'ready');
}

async function visitGames(page, origin) {
  for (const slug of paperGames) {
    await page.locator('main a#' + slug).click();
    await page.waitForURL(origin + '/papergames/' + slug + '.html');
    const rules = page.locator('.site-nav').getByRole('link', {name: 'Правила', exact:true});
    await rules.click();
    await page.waitForURL(origin + '/papergames/' + slug + '-rules.html');
    assert.match(await page.locator('main').innerText(), /[А-Яа-яЁё]{4}/u);
    await page.getByRole('link', {name: /В Игротеку/u}).filter({visible: true}).first().click();
    await page.waitForURL(origin + mirror + '#' + slug);
    assert.ok(await page.locator('#' + slug).isVisible(), 'return anchor for ' + slug);
    await page.locator('main a#' + slug).click();
    await page.waitForURL(origin + '/papergames/' + slug + '.html');
    await page.getByRole('link', {name: /В Игротеку/u}).filter({visible: true}).first().click();
    await page.waitForURL(origin + mirror + '#' + slug);
  }
}

async function verify(engine, oldFile) {
  const oldName = nameOf(oldFile('papergames/sw.js'));
  const currentName = nameOf(localFile('papergames/sw.js'));
  assert.ok(oldName && currentName, 'worker cache names');
  let file = oldFile;
  const server = await serve(filename => file(filename));
  const browser = await launch(engine);
  const {origin} = server;
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/');
    await save(page);
    await page.goto(origin + mirror);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.ok(await page.evaluate(name => caches.has(name), oldName), 'real cache from ' + oldRef);
    await page.evaluate(async ({neighbor, sentinel}) => {
      await (await caches.open(neighbor)).put(sentinel, new Response('keep'));
      localStorage.setItem('stage5-neighbor-save', 'keep');
    }, {neighbor, sentinel});

    assert.notEqual(currentName, oldName, 'worker version must change');
    assert.equal(nameOf(localFile('library/offline.js')), currentName, 'offline status agrees with worker');
    const game = await page.context().newPage();
    await game.goto(origin + '/papergames/sudoku.html');
    await game.locator('#sudoku-level-inline').selectOption('easy');
    await game.locator('#start-sudoku-game').click();
    const saveKey = 'einkchess_save_sudoku';
    await game.waitForFunction(key => localStorage.getItem(key), saveKey);
    await game.locator('#board-container').waitFor({state: 'visible'});
    const before = await game.evaluate(key => localStorage.getItem(key), saveKey);
    assert.ok(before, 'in-progress Sudoku from the old version');
    file = localFile;
    await page.goto(origin + '/');
    await save(page);
    console.log(engine, 'updated via Save button in fresh root catalog with old Sudoku open');
    await page.waitForFunction(async ({oldName, currentName}) => {
      const names = await caches.keys();
      return names.includes(currentName) && !names.includes(oldName);
    }, {oldName, currentName});
    await page.goto(origin + mirror);
    await page.waitForFunction(() => document.getElementById('library-offline-status')?.dataset.state === 'ready');
    await server.stop();
    const control = await page.context().newPage();
    await assert.rejects(control.goto(origin + '/stage5-uncached-control', {timeout: 5000}));
    await control.close();

    await game.reload();
    await game.locator('#board-container').waitFor({state: 'visible'});
    assert.deepEqual(JSON.parse(await game.evaluate(key => localStorage.getItem(key), saveKey)), JSON.parse(before));
    await game.close();
    const mirrorResponse = await page.goto(origin + mirror);
    assert.ok(mirrorResponse.fromServiceWorker(), 'offline mirror uses service worker');
    assert.equal(await page.locator('main a').count(), 12);
    await visitGames(page, origin);
    const preserved = await page.evaluate(async ({neighbor, sentinel}) => ({
      cached: await (await (await caches.open(neighbor)).match(sentinel))?.text(),
      saved: localStorage.getItem('stage5-neighbor-save'),
      scopes: (await navigator.serviceWorker.getRegistrations()).map(reg => new URL(reg.scope).pathname),
    }), {neighbor, sentinel});
    assert.deepEqual(preserved, {cached: 'keep', saved: 'keep', scopes: ['/papergames/']});
    assert.deepEqual(errors, [], 'page errors');
    console.log('PASS', engine, oldName + ' → ' + currentName, '7 offline games, rules and anchored returns');
  } finally {
    await browser.close();
    await server.stop();
  }
}

async function run() {
  const oldFile = baseline();
  for (const engine of ['chromium', 'webkit']) {
    try {
      await verify(engine, oldFile);
    } catch (error) {
      console.error('FAIL', engine, error.stack);
      process.exitCode = 1;
    }
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
