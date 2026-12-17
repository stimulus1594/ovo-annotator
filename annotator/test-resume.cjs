// Exercises browser restarts in a disposable Chrome profile, using only example media.
const { mkdtemp, mkdir, copyFile, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const previous = new URL(process.argv[2] || 'http://127.0.0.1:8765/');
previous.searchParams.set('review', '1');
const url = previous.href;

async function run() {
  const tmp = await mkdtemp(join(tmpdir(), 'ovo-restore-'));
  const errors = [];
  let context, p;
  const field = (s) => p.locator(s);
  const click = (s) => field(s).click();
  const ready = () => p.waitForFunction(() => {
    const v = document.querySelector('#player');
    return v?.readyState >= 2 && !v.seeking;
  });
  const checkpoint = () => p.waitForFunction(() => {
    const [id, name] = JSON.parse(localStorage.getItem('ovo:last'));
    const last = JSON.parse(localStorage.getItem('ovo:place:' + id));
    return last?.author === name && Math.abs(last.time - 12.5) < 0.01;
  });
  async function open() {
    context = await chromium.launchPersistentContext(join(tmp, 'profile'), {
      channel: 'chrome', headless: true, viewport: { width: 1360, height: 860 },
    });
    p = context.pages()[0];
    p.setDefaultTimeout(8500);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
  }
  const data = () => p.evaluate(() => {
    const [id, name] = JSON.parse(localStorage.getItem('ovo:last'));
    return localStorage.getItem('ovo:v1:' + id + ':' + name);
  });
  try {
    const folder = join(tmp, '已完成');
    for (const [name, video] of [['A', 'coffee'], ['B', 'printer']]) {
      await mkdir(join(folder, name), { recursive: true });
      await copyFile(join(__dirname, 'cases', video + '.mp4'), join(folder, name, 'example.mp4'));
    }
    await open();
    await ready();
    await field('#folderInput').setInputFiles(folder);
    await field('#astraCheck').waitFor();
    await ready();
    await click('[data-row="1"] [data-open]');
    await p.waitForFunction(() => document.getElementById('title').textContent === 'C002');
    await ready();
    await click('#authors');
    await field('#newName').fill('第二稿');
    await click('#create');
    await click('#astraCheck');
    await field('#caseGoal').fill('检查托盘');
    await click('#saveCheck');
    await field('#rate').selectOption({ label: '1.5×' });
    await field('#player').evaluate((v) => { v.currentTime = 12.5; });
    await ready();
    await checkpoint();
    const saved = await data();
    await context.close();
    await open();
    await field('#caseGoal').waitFor();
    await ready();
    assert.equal(await field('#title').innerText(), 'C002');
    assert.equal(await field('#author').innerText(), '第二稿');
    assert.equal(await field('#caseGoal').inputValue(), '检查托盘');
    assert.equal(await field('#rate').inputValue(), '1.5×');
    assert.equal(await field('#clock').innerText(), '00:12.500');
    assert.equal(await field('#caseList .caseCard').count(), 2);
    assert.equal(await data(), saved);

    if (url.startsWith('http')) {
      // Use an actual serializable, browser-owned file handle. No OS grants.
      const { makeZip } = await import('./static/case-files.mjs');
      const bytes = await makeZip([['已完成/B/example.mp4', await readFile(join(__dirname, 'cases/printer.mp4'))]]).arrayBuffer();
      await p.evaluate(async (base64) => {
        const dir = await navigator.storage.getDirectory();
        const handle = await dir.getFileHandle('local.zip', { create: true });
        const stream = await handle.createWritable();
        await stream.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
        await stream.close();
        window.showOpenFilePicker = async () => [handle];
      }, Buffer.from(bytes).toString('base64'));
      await click('#chooseZip');
      await p.waitForFunction(() => document.querySelectorAll('.caseCard').length === 1 &&
        document.getElementById('title').textContent === 'C001');
      await ready();
      await field('#caseGoal').waitFor();
      const savedZip = await data();
      await context.close();
      await open();
      await field('#caseGoal').waitFor();
      await ready();
      assert.equal(await data(), savedZip);
      // Exercise the denied-permission screen with the isolated test handle.
      await p.addInitScript(() => {
        if (sessionStorage.getItem('simulate-denied')) {
          FileSystemHandle.prototype.queryPermission = async () => 'prompt';
          FileSystemHandle.prototype.requestPermission = async () => 'denied';
        }
      });
      await p.evaluate(() => sessionStorage.setItem('simulate-denied', '1'));
      await p.reload();
      await click('#resumeAccess');
      await p.waitForFunction(() => document.getElementById('resumeInfo').innerText.includes('尚未获得'));
      assert.equal(await data(), savedZip);
      await p.evaluate(() => sessionStorage.removeItem('simulate-denied'));
      await p.reload();
      await field('#caseGoal').waitFor();
      assert.equal(await data(), savedZip);

      // A replaced ZIP may still have the same file name and case number.
      const other = await makeZip([['已完成/B/example.mp4', await readFile(join(__dirname, 'cases/coffee.mp4'))]]).arrayBuffer();
      await p.evaluate(async (base64) => {
        const h = await (await navigator.storage.getDirectory()).getFileHandle('local.zip');
        const stream = await h.createWritable();
        await stream.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
        await stream.close();
      }, Buffer.from(other).toString('base64'));
      await p.reload();
      await p.waitForFunction(() => document.getElementById('resumeInfo').innerText.includes('重新选择'));
      assert.equal(await data(), savedZip);
      assert.equal(await field('#player').evaluate((v) => v.currentSrc), '');
    }
    assert.deepEqual(errors, []);
    console.log('Restart, draft identity, playback position and source recovery passed', url);
  } catch (error) {
    if (!p.isClosed()) console.error(await field('#resumeInfo').textContent(), await field('#toast').textContent(), errors);
    throw error;
  } finally {
    await context?.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
run().catch((e) => { console.error(e); process.exitCode = 1; });
