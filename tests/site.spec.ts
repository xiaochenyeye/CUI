import {test,expect} from '@playwright/test';

test('site uses both particle modes; disabling persists without a decorative canvas',async({page})=>{
  await page.goto('/');
  const sw=page.getByRole('switch',{name:'CUI 动效'});
  const canvas=page.locator('canvas[data-site-motion]');
  await page.getByRole('button',{name:'离散',exact:true}).click();
  await expect(canvas).toHaveAttribute('data-site-motion','scatter');
  await expect(canvas).toHaveAttribute('data-pixel-size','1');
  await sw.click();await expect(canvas).toHaveCount(0);
  await page.reload();await expect(sw).toHaveAttribute('aria-checked','false');
  await page.getByRole('link',{name:/开始接入/}).click();await expect(page).toHaveURL(/#integration$/);
  const react=page.getByRole('tab',{name:'React'});await react.click();await expect(react).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('tabpanel',{name:'React',exact:true})).toContainText('@gpu-ui/react');await expect(canvas).toHaveCount(0);
  await sw.click();await page.getByRole('tab',{name:'Vue'}).click();await expect(canvas).toHaveAttribute('data-site-motion','assemble');
  await page.goBack();await expect(page).not.toHaveURL(/#integration$/);
});

test('mobile menu and FAQ work with reduced motion',async({page})=>{
  await page.setViewportSize({width:375,height:812});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
  await page.getByRole('button',{name:'菜单'}).click();await page.getByRole('link',{name:'常见问题'}).click();
  const question=page.getByRole('button',{name:/设备不支持 GPU/});await question.click();await expect(question).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#answer-2')).toBeVisible();await expect(page.locator('canvas[data-site-motion]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
