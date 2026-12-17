const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require(path.join(process.env.PLAYWRIGHT_MODULE_ROOT ||
  'C:/Users/alex_/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules', 'playwright'));

const root = path.resolve(__dirname, '../..');
const output = path.join(root, '_work/stage5-checks');
const games = ['cryptographer', 'arcomage-hd', 'rsvp', 'jellybattle', 'sumplete',
  'sudoku', 'nonogram', 'kakuro', 'hashi', 'skyscrapers', 'klondike', 'freecell'];
const paperGames = games.slice(5);
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.json':'application/json',
  '.svg':'image/svg+xml', '.png':'image/png', '.woff2':'font/woff2', '.webmanifest':'application/manifest+json'};

async function serve(resolveFile) {
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
    const allowed = /^(?:index\.html|(?:library|papergames)\/(?:[\w.-]+\/)*[\w.-]+)$/u.test(filename)
      && !filename.split('/').includes('..');
    const body = allowed ? resolveFile(filename) : undefined;
    if (!body) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'content-type': (types[path.extname(filename)] || 'application/octet-stream') + '; charset=utf-8',
      'cache-control': 'no-store',
    }).end(body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { origin: 'http://127.0.0.1:' + server.address().port, stop: () => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  }};
}

function localFile(filename) {
  const file = path.join(root, filename);
  return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : undefined;
}

function launch(engine) {
  const defaultPaths = {
    chromium: 'chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe',
    webkit: 'webkit-2359/Playwright.exe',
  };
  return { chromium, webkit }[engine].launch({ executablePath:
    process.env['PLAYWRIGHT_' + engine.toUpperCase() + '_EXECUTABLE'] ||
    'C:/Users/alex_/AppData/Local/ms-playwright/' + defaultPaths[engine] });
}

module.exports = { root, output, games, paperGames, serve, localFile, launch };
