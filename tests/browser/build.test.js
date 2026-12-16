import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { HOST, ROOT, openPage } from './helpers.js';

const DIST = join(ROOT, 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff', '.woff2': 'font/woff2' };

// Serves the built files under a folder and nothing else, as any plain web host would.
async function serve(folder) {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://any').pathname;
    const name = path === folder ? 'index.html' : path.slice(folder.length);
    const body = path.startsWith(folder) && !name.includes('..') && await readFile(join(DIST, name)).catch(() => null);
    response.writeHead(body ? 200 : 404, { 'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream' });
    response.end(body || '');
  });
  await new Promise((done) => server.listen(0, HOST, done));
  return server;
}

before(() => {
  // The development server marks this process as development, so the build gets its own.
  const { NODE_ENV, ...env } = process.env;
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], { cwd: ROOT, env });
});

let server;
after(() => server?.close());

for (const folder of ['/', '/some/folder/']) {
  test(`the built page works from ${folder}, without other sites`, async () => {
    server?.close();
    server = await serve(folder);
    const site = `http://${HOST}:${server.address().port}`;
    const requests = [];
    const { page, close } = await openPage(`${site}${folder}`, { setup: (opened) => opened.on('request', (request) => requests.push(request.url())) });
    try {
      await page.getByRole('button', { name: 'Open an example' }).click();
      await page.getByRole('button', { name: '3D' }).click();
      await page.waitForFunction(() => document.querySelector('.slider input').value === '1');
      await page.getByRole('button', { name: 'Roof', exact: true }).click();
      await page.getByRole('button', { name: 'Whole roof' }).click();
      await page.getByRole('menuitemradio', { name: 'Hip' }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'File' }).click();
      await page.getByRole('menuitem', { name: 'Save a copy' }).click();
      assert.equal(JSON.parse(await readFile(await (await download).path(), 'utf8')).roof, 'hip');
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => typeof window.houseBuilder), 'undefined');
      assert.ok(requests.some((from) => from.includes('dm-sans')));
      const isOwn = (from) => from.startsWith(`${site}${folder}`) || from.startsWith('data:') || from.startsWith(`blob:${site}`);
      assert.deepEqual(requests.filter((from) => !isOwn(from)), []);
    } finally {
      await close();
    }
  });
}

test('the build leaves out the test hook', async () => {
  const files = (await readdir(DIST, { recursive: true })).filter((name) => /\.(js|html|css)$/.test(name));
  assert.ok(files.some((name) => name.endsWith('.js')));
  for (const name of files) assert.ok(!(await readFile(join(DIST, name), 'utf8')).includes('houseBuilder'), name);
});
