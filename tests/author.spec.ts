import { test, expect } from '@playwright/test';

test('author binds real interactions, revises exit, undoes and persists', async ({ page }) => {
  await page.goto('/author.html');
  const plan = () => page.locator('#json').textContent().then(s => JSON.parse(s!));
  await page.getByRole('button',{name:'生成并应用'}).click();
  expect((await plan()).enter.effect).toBe('meteor');
  await page.locator('[data-object="guide"]').click();
  await expect(page).toHaveURL(/scene=guide/);
  await page.goBack(); await expect(page.locator('.scene:last-child [data-object="camera"]')).toBeVisible();
  await page.getByRole('button',{name:'在页面点选'}).click();
  await page.locator('.scene:last-child [data-object="camera"]').click();
  await expect(page.locator('#object')).toHaveValue('camera');
  await page.getByRole('button',{name:'生成并应用'}).click();
  const original=await plan();expect(original.enter.effect).toBe('shared');
  await page.locator('#prompt').fill('保留这个打开动画，只把关闭改成快速淡出');
  await page.getByRole('button',{name:'生成并应用'}).click();
  expect((await plan()).enter).toEqual(original.enter);expect((await plan()).exit.effect).toBe('fade');
  await page.getByRole('button',{name:'撤销修改'}).click();expect(await plan()).toEqual(original);
  await page.getByRole('button',{name:'保存配方'}).click();await page.reload();await page.locator('#object').selectOption('camera');expect(await plan()).toEqual(original);
  await page.locator('[data-object="camera"]').click();await expect(page).toHaveURL(/scene=camera/);
  await expect(page.locator('#stage .detail h2')).toHaveText('夜色街拍套装');
});

test('model patch is validated against the selected object and user instruction',async({page})=>{
  await page.goto('/author.html');await page.locator('#object').selectOption('camera');await page.locator('#generate').click();
  const before=JSON.parse((await page.locator('#json').textContent())!);
  await page.route('**/api/motion-author',route=>route.fulfill({json:{patch:{exit:{effect:'fade',durationMs:140}}}}));
  await page.locator('#mode').selectOption('ai');await page.locator('#prompt').fill('只把关闭改成快速淡出');await page.locator('#generate').click();
  await expect(page.locator('#status')).toContainText('AI 配方已应用');const after=JSON.parse((await page.locator('#json').textContent())!);
  expect(after.enter).toEqual(before.enter); expect(after.exit).toEqual({effect:'fade',durationMs:140});
});
