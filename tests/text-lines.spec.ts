import { expect, test } from '@playwright/test';

test('a marked paragraph follows browser line breaks and retains its animation target after reflow', async ({ page }) => {
  await page.goto('/compiler.html');
  await expect(page.locator('#host')).toHaveAttribute('data-gpu-state', 'ready');
  await page.evaluate(() => {
    const paragraph = document.createElement('p');
    paragraph.dataset.motionId = 'paragraph';
    paragraph.textContent = 'One two three four five six seven eight nine ten. 商品描述会随布局自动换行。';
    Object.assign(paragraph.style, { whiteSpace: 'normal', width: '140px' });
    document.querySelector('[data-gpu-root]')!.append(paragraph);
  });
  const compare = () => page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-motion-id="paragraph"]')!;
    const node = window.compilerDemo!.getNode('paragraph');
    const range = document.createRange();
    range.selectNodeContents(el);
    const bounds = range.getBoundingClientRect();
    return {
      actual: node?.children.map(line => [line.layout.x, line.layout.y, line.layout.width]),
      expected: [...range.getClientRects()].map(line => [line.left - bounds.left, line.top - bounds.top, line.width]),
      text: node?.children.map(line => line.text).join('').replace(/\s/g, ''),
      original: el.textContent!.replace(/\s/g, ''),
    };
  });
  await expect.poll(async () => (await compare()).actual?.length ?? 0).toBeGreaterThan(1);
  const narrow = await compare();
  expect(narrow.actual).toEqual(narrow.expected);
  expect(narrow.text).toBe(narrow.original);
  const identity = await page.evaluateHandle(() => window.compilerDemo!.getNode('paragraph'));
  await page.locator('[data-motion-id="paragraph"]').evaluate(el => { el.style.width = '900px'; });
  await expect.poll(async () => (await compare()).actual?.length).toBe(1);
  expect(await page.evaluate(original => original === window.compilerDemo!.getNode('paragraph'), identity)).toBe(true);
  await identity.dispose();
});
