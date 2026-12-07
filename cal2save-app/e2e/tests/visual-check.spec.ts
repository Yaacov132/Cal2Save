import { test, gotoApp, simulateKeyboard } from './fixtures';
// Not an assertion test: saves screenshots for a human to eyeball (e2e/screens/).
test('screens: savings modal with keyboard', async ({ app }, info) => {
  await gotoApp(app, '/savings');
  await app.getByRole('button', { name: /הוסף יעד חיסכון/ }).first().click();
  await app.getByPlaceholder(/תיק השקעות/).click();
  await simulateKeyboard(app, 260);
  await app.getByRole('button', { name: 'שמור יעד' }).scrollIntoViewIfNeeded();
  await app.screenshot({ path: `screens/${info.project.name}-savings-modal-keyboard.png` });
});
