import { runSerially } from '../src/utils/keyedQueue.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('runSerially', () => {
  test('jobs with one key never overlap and run in arrival order', async () => {
    const log = [];
    let running = 0;
    let maxRunning = 0;
    const job = (name, ms) => async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      log.push(`start ${name}`);
      await sleep(ms);
      log.push(`end ${name}`);
      running -= 1;
      return name;
    };
    const results = await Promise.all([runSerially('k', job('a', 20)), runSerially('k', job('b', 1)), runSerially('k', job('c', 5))]);
    expect(results).toEqual(['a', 'b', 'c']);
    expect(maxRunning).toBe(1);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  test('different keys run in parallel', async () => {
    let running = 0;
    let maxRunning = 0;
    const job = async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await sleep(15);
      running -= 1;
    };
    await Promise.all([runSerially('x', job), runSerially('y', job), runSerially('z', job)]);
    expect(maxRunning).toBe(3);
  });

  test('a failing job rejects its own caller only; the next job still runs', async () => {
    const failing = runSerially('k2', async () => {
      await sleep(5);
      throw new Error('boom');
    });
    const next = runSerially('k2', async () => 'fine');
    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('fine');
  });

  test('returns the job result and does not leak the key once the queue is empty', async () => {
    await expect(runSerially('k3', async () => 42)).resolves.toBe(42);
    // Run again with the same key: starts immediately (nothing left from the previous run).
    const t0 = Date.now();
    await runSerially('k3', async () => {});
    expect(Date.now() - t0).toBeLessThan(50);
  });

  test('a hung job gives up its place after the timeout: the next job of the key still runs and the caller gets 503 QUEUE_TIMEOUT', async () => {
    const hung = runSerially('k4', () => new Promise(() => {}), 40);
    const next = runSerially('k4', async () => 'after', 1000);
    await expect(hung).rejects.toMatchObject({ status: 503, code: 'QUEUE_TIMEOUT' });
    await expect(next).resolves.toBe('after');
  });
});
