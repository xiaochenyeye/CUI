import { expect, test } from '@playwright/test';

test('edition links preserve the selected component and unmodified entries remain native', async ({ page }) => {
  await page.goto('/antd-modal.html?edition=original&component=input');
  await page.getByLabel('名称').fill('AntD');
  await expect(page.getByRole('status')).toContainText('4 个字符');
  await page.getByRole('link', { name: 'CUI 改造版' }).click();
  await expect(page).toHaveURL(/edition=cui&component=input/);
  await expect(page.getByText(/沿用原版/)).toBeVisible();
  await page.getByRole('link', { name: 'Button 按钮' }).click();
  await page.getByRole('button', { name: '主要按钮' }).click();
  await expect(page.getByRole('status')).toContainText('1 次');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByLabel('名称')).toBeVisible();
});

test('GPU surface opens a real AntD dialog and hands focus back on close', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/antd-modal.html');
  const trigger = page.getByRole('button', { name: '打开弹窗' });
  const shared = page.locator('[data-phase]');
  await expect(shared.getByRole('status')).toContainText('就绪');
  await trigger.click();
  const layer = page.locator('canvas[data-modal-surface]');
  await expect(layer).toBeVisible();
  await expect(layer).toHaveCSS('pointer-events', 'none');
  await expect(shared).toHaveAttribute('data-phase','open');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Basic Modal');
  await expect(dialog).toHaveCount(1);
  await expect(dialog.locator('[data-react-gpu]')).toHaveAttribute('data-gpu-state', 'ready');
  await expect(dialog.locator('canvas')).toHaveCount(1);
  await dialog.getByRole('button',{ name:/^确\s*认$/ }).click();
  await expect(shared).toHaveAttribute('data-phase','closed');
  await expect(shared.getByRole('status')).toHaveText('已确认');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(shared).toHaveAttribute('data-phase','open');
  await page.keyboard.press('Escape');
  await expect(shared).toHaveAttribute('data-phase','closed');
  await expect(shared.getByRole('status')).toHaveText('已取消');
  expect(errors).toEqual([]);
});

test('Esc during opening reverses the active transaction', async ({ page }) => {
  await page.goto('/antd-modal.html');
  const shared = page.locator('[data-phase]');
  await expect(shared.getByRole('status')).toContainText('就绪');
  await page.getByRole('button', { name: '打开弹窗' }).click();
  await expect(page.locator('canvas[data-modal-surface]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shared).toHaveAttribute('data-phase', 'closed');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('canvas[data-modal-surface]')).toBeHidden();
});

test('unavailable GPU leaves the real AntD modal and its DOM content usable', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, self, args) { return String(args[0]).includes('webgl') ? null : Reflect.apply(target, self, args); },
    });
  });
  await page.goto('/antd-modal.html');
  await expect(page.getByRole('status')).toContainText('原生弹窗可用');
  await page.getByRole('button', { name: '打开弹窗' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-react-gpu]')).toHaveAttribute('data-gpu-state', 'fallback');
  await expect(dialog.locator('[data-gpu-root]')).toHaveCSS('opacity', '1');
  await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('mask click and close icon use AntD cancellation', async ({ page }) => {
  await page.goto('/antd-modal.html');
  const trigger = page.getByRole('button', { name: '打开弹窗' });
  for (const via of ['mask', 'icon']) {
    await trigger.click();
    await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'open');
    if (via === 'mask') await page.locator('.ant-modal-wrap').click({ position: { x: 5, y: 5 } });
    else await page.getByRole('button', { name: '关闭弹窗' }).click();
    await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'closed');
    await expect(trigger).toBeFocused();
  }
});

test('official reference and reduced motion example both remain usable',async ({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/antd-modal.html');
  await page.getByRole('link',{name:'原版 Ant Design'}).click();
  await page.getByRole('button',{name:'打开弹窗',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('Basic Modal');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByRole('button', { name: '关闭弹窗' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('link',{name:'CUI 改造版'}).click();
  await page.getByRole('button',{name:'打开弹窗'}).click();
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase','open');
  await page.getByRole('button',{name:/^取\s*消$/}).click();
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase','closed');
});
