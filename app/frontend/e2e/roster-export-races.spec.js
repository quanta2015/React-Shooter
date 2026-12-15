import { test, expect, login, createTraining, api } from './support/app';

test('a swap after the roster read is rechecked before downloading even with a stale live snapshot', async ({ page }) => {
  await login(page);
  const a = await createTraining(page, 2, 'rifle');
  const initial = await api(page, '/trainings/' + a.trainingId + '/snapshot');
  // Freeze SSE-triggered snapshot reads to reproduce the delay/disconnection window.
  await page.route('**/api/trainings/' + a.trainingId + '/snapshot*', route => route.fulfill({ json: { code: 200, data: initial } }));
  let release, seen;
  const held = new Promise(resolve => { release = resolve; });
  const intercepted = new Promise(resolve => { seen = resolve; });
  await page.route('**/rosterPdf-*.js', async route => { const response = await route.fetch(); seen(); await held; await route.fulfill({ response }); });
  await page.goto('/#/training?trainingId=' + a.trainingId);
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await page.getByRole('button', { name: '导出名单 PDF', exact: true }).click();
  await intercepted;
  await api(page, '/rounds/' + a.roundId + '/swap', { leftAssignmentId: initial.viewed.assignments[0].id, rightAssignmentId: initial.viewed.assignments[1].id, expectedRevision: initial.revision });
  release();
  await expect(page.getByRole('alert')).toContainText('分组已变化');
  expect(downloads).toHaveLength(0);
});

test('the PDF renderer stops after cancellation instead of rendering the remaining pages', async ({ page }) => {
  await login(page);
  const a = await createTraining(page, 1, 'rifle');
  await page.goto('/#/training?trainingId=' + a.trainingId);
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出名单 PDF', exact: true }).click();
  await downloaded;
  const result = await page.evaluate(async () => {
    const modulePath = performance.getEntriesByType('resource').find(r => /\/rosterPdf-[^/]+\.js/.test(r.name)).name;
    const { createRosterPdf } = await import(modulePath);
    const controller = new AbortController();
    const originalCreate = document.createElement.bind(document);
    let canvases = 0;
    document.createElement = function(tag, ...args) {
      if (tag === 'canvas') canvases++;
      return originalCreate(tag, ...args);
    };
    // Abort at the first between-page yield; the next page must never allocate a canvas.
    const originalTimeout = window.setTimeout;
    window.setTimeout = function(fn, delay, ...args) {
      if (delay === 0 && canvases) return originalTimeout(() => { controller.abort(); fn(...args); }, delay);
      return originalTimeout(fn, delay, ...args);
    };
    try {
      await createRosterPdf({ trainingName: '取消导出测试', roundNo: 1, assignments: Array.from({ length: 48 }, (_, i) => ({ groupNo: Math.floor(i / 14) + 1, lane: i % 14 + 1, student: { name: '学生' + i, externalId: String(i) } })), signal: controller.signal });
      return { canvases, aborted: false };
    } catch (e) { return { canvases, aborted: e.name === 'AbortError' }; }
    finally { document.createElement = originalCreate; window.setTimeout = originalTimeout; }
  });
  expect(result).toEqual({ canvases: 1, aborted: true });
});
