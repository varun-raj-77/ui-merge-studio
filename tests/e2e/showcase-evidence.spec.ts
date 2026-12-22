import { expect, test, type FrameLocator, type Page } from '@playwright/test';

const compareUrl = '/?mode=showcase&view=compare&select=parts';
const versionA = (page: Page) => page.frameLocator('iframe[title="Version A live application"]');
const versionB = (page: Page) => page.frameLocator('iframe[title="Version B live application"]');
const combined = (page: Page) => page.frameLocator('iframe[title="Combined result application"]');

async function noOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
}

async function keepQuickView(page: Page, product: string) {
  await versionB(page).getByRole('heading', { name: product }).locator('xpath=ancestor::article').evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.getByRole('button', { name: `Keep Quick View on ${product} from Version B` }).click();
}

async function keepSidebar(page: Page) {
  await versionA(page).getByRole('complementary', { name: 'Category sidebar' }).evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.getByRole('button', { name: 'Keep Category sidebar from Version A' }).click();
}

async function setTryMode(page: Page) {
  const control = page.getByRole('button', { name: 'Return to Try mode' });
  if (await control.isVisible()) await control.click();
}

async function setPickMode(page: Page) {
  const control = page.getByRole('button', { name: 'Pick parts' });
  if (await control.isVisible()) await control.click();
}

async function cardHasQuickView(frame: FrameLocator, product: string, expected: boolean) {
  const card = frame.locator('article').filter({ hasText: product });
  await expect(card).toHaveCount(1);
  const button = card.getByRole('button', { name: 'Quick view' });
  if (expected) await expect(button).toBeVisible(); else await expect(button).toHaveCount(0);
}

test.describe('outcome-first landing', () => {
  test('communicates the product without exposing implementation detail', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?mode=showcase');
    await expect(page.getByRole('heading', { name: 'Build the version you actually want.' })).toBeVisible();
    await expect(page.getByText('Compare parallel implementations, select the parts you prefer, and create one verified branch.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try interactive demo' })).toBeVisible();
    await expect(page.getByText(/branch-a|branch-b|dependency closure/i)).toHaveCount(0);
  });
});

test.describe('mode-free comparison workspace', () => {
  test('supports the complete desktop journey with exact result, evidence, refusal, and recovery', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(compareUrl);
    await expect(page.locator('.mode-toggle')).toHaveCount(0);
    await expect(page.getByTitle('Version A live application')).toBeVisible();
    await expect(page.getByTitle('Version B live application')).toBeVisible();
    await expect(page.getByTitle('Combined result application')).not.toBeVisible();

    await setTryMode(page);
    await versionA(page).getByRole('button', { name: 'Desk' }).click();
    await expect(versionB(page).getByLabel('Browse category')).toHaveValue('desk');
    await versionA(page).getByRole('button', { name: 'All' }).click();
    await setPickMode(page);
    await keepQuickView(page, 'Studio Speaker');
    await keepQuickView(page, 'Carry Case');
    await keepSidebar(page);
    await expect(page.getByRole('complementary', { name: 'Current selections' })).toContainText('3 picked');

    await page.getByRole('button', { name: 'Remove Quick View on Studio Speaker' }).click();
    await expect(page.getByRole('complementary', { name: 'Current selections' })).toContainText('2 picked');
    await page.getByRole('button', { name: /Combine 2 parts/ }).click();
    await expect(page.getByRole('heading', { name: 'Combined result' })).toBeVisible();
    await expect(page.getByTitle('Version A live application')).not.toBeVisible();
    await expect(page.getByTitle('Version B live application')).not.toBeVisible();
    await expect(combined(page).getByRole('complementary', { name: 'Category sidebar' })).toBeVisible();
    await expect(combined(page).getByRole('button', { name: 'Quick view' })).toHaveCount(1);
    await cardHasQuickView(combined(page), 'Carry Case', true);
    await cardHasQuickView(combined(page), 'Arc Headphones', false);

    await page.getByRole('button', { name: 'Compare again' }).click();
    await page.getByRole('button', { name: 'Inspect Quick View · Carry Case selection' }).click();
    await page.getByRole('button', { name: 'Inspect evidence' }).click();
    const evidence = page.getByRole('dialog', { name: 'Quick View · Carry Case' });
    await expect(evidence).toContainText('ProductQuickViewShelf');
    await evidence.getByRole('tab', { name: 'dependencies' }).click();
    await expect(evidence).toContainText('Hooks');
    await evidence.getByRole('tab', { name: 'verification' }).click();
    await expect(evidence).toContainText('TypeScript');
    await expect(evidence).toContainText('AST-selected feature test modules');
    await expect(evidence).toContainText('production Vite application');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'More workspace actions' }).click();
    await page.getByRole('menuitem', { name: 'Experimental Product-ID change' }).click();
    await page.getByRole('button', { name: 'Review refusal' }).click();
    const conflict = page.getByRole('dialog', { name: 'Cannot combine safely' });
    await expect(conflict).not.toContainText('src/types/product.ts#Product');
    await conflict.getByRole('button', { name: 'Why?' }).click();
    await expect(conflict).toContainText('src/types/product.ts#Product');
    await expect(conflict).toContainText('One selected slice replaces the existing Product contract');
    await conflict.getByRole('button', { name: 'Change selection' }).click();
    await expect(page.getByRole('button', { name: /Combine 2 parts/ })).toBeVisible();
  });

  test('keeps a real Version A sidebar selection available after selecting two distant Version B controls', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Repeat the exact sequence that intermittently failed in CI, on fresh
    // navigations rather than only asserting the initial overlay state.
    for (let iteration = 0; iteration < 2; iteration++) {
      await test.step(`rendered selection round ${iteration + 1}`, async () => {
        await page.goto(compareUrl);
        await expect(page.getByTitle('Version A live application')).toBeVisible();
        await expect(page.getByTitle('Version B live application')).toBeVisible();
        await setTryMode(page);
        await versionA(page).getByRole('button', { name: 'Desk' }).click();
        await expect(versionB(page).getByLabel('Browse category')).toHaveValue('desk');
        await versionA(page).getByRole('button', { name: 'All' }).click();
        await setPickMode(page);
        await expect(page.getByRole('button', { name: 'Return to Try mode' })).toBeVisible();
        await keepQuickView(page, 'Studio Speaker');
        await keepQuickView(page, 'Carry Case');

        const sidebar = versionA(page).getByRole('complementary', { name: 'Category sidebar' });
        await sidebar.evaluate(element => element.scrollIntoView({ block: 'center' }));
        const keep = page.getByRole('button', { name: 'Keep Category sidebar from Version A' });
        // A missing, unmounted, hidden or stale control fails the real browser
        // test; do not substitute a direct state update or artificial success.
        await expect(keep).toBeVisible();
        try {
          // A real pointer click must succeed promptly once the overlay is
          // visible. A bounded failure lets us capture frame/DOM evidence.
          await keep.click({ timeout: 5_000 });
        } catch (error) {
          const parent = await page.evaluate(() => {
            const shell = document.querySelector<HTMLElement>('[data-selection-mode]');
            const region = document.querySelector<HTMLElement>('.ums-selection-region[data-ums-scope="category-sidebar"]');
            const bounds = region?.getBoundingClientRect();
            const style = region ? getComputedStyle(region) : null;
            return {
              pickMode: shell?.dataset.selectionMode ?? null,
              regionPresent: Boolean(region),
              ariaHidden: region?.getAttribute('aria-hidden') ?? null,
              visibility: style?.visibility ?? null,
              display: style?.display ?? null,
              geometry: bounds ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } : null,
              allRegionScopes: Array.from(document.querySelectorAll<HTMLElement>('.ums-selection-region'))
                .map(item => ({ scope: item.dataset.umsScope ?? null, hidden: item.getAttribute('aria-hidden') }))
            };
          }).catch(reason => ({ diagnosticError: String(reason) }));
          const sourceFrame = await versionA(page).locator('body').evaluate(body => ({
            frameScrollY: body.ownerDocument.defaultView?.scrollY ?? null,
            scopes: Array.from(body.querySelectorAll<HTMLElement>('[data-ums-scope]'))
              .map(item => ({
                scope: item.dataset.umsScope ?? null,
                rect: (() => {
                  const rect = item.getBoundingClientRect();
                  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
                })()
              }))
          })).catch(reason => ({ diagnosticError: String(reason) }));
          console.error('[UMS-52 overlay diagnostic]', JSON.stringify({ parent, sourceFrame }));
          throw error;
        }
        await expect(page.getByRole('complementary', { name: 'Current selections' })).toContainText('3 picked');
        await expect(page.getByRole('button', { name: 'Remove Category sidebar' })).toHaveAttribute('aria-pressed', 'true');
      });
    }
  });

  test('synchronizes Try scrolling but keeps both preview scroll positions independent while picking', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(compareUrl);
    await setTryMode(page);
    const sourceA = versionA(page).locator('body');
    const sourceB = versionB(page).locator('body');
    const readScroll = (body: HTMLElement) => {
      const view = body.ownerDocument.defaultView!;
      return {
        top: view.scrollY,
        max: Math.max(0, body.ownerDocument.documentElement.scrollHeight - view.innerHeight)
      };
    };

    await expect(versionA(page).getByRole('complementary', { name: 'Category sidebar' })).toBeVisible();
    await expect(versionB(page).getByRole('heading', { name: 'Arc Headphones' })).toBeVisible();
    const aHeight = await sourceA.evaluate(readScroll);
    const bHeight = await sourceB.evaluate(readScroll);
    expect(aHeight.max).toBeGreaterThan(100);
    expect(bHeight.max).toBeGreaterThan(100);

    // In Try mode the controlled app emits real scroll intent, which is
    // normalized and applied to the other running version.
    await sourceA.evaluate((body, max) => body.ownerDocument.defaultView!.scrollTo(0, Math.round(max * 0.75)), aHeight.max);
    await expect.poll(async () => (await sourceB.evaluate(readScroll)).top).toBeGreaterThan(30);

    await setPickMode(page);
    await expect(page.locator('main.comparison-shell')).toHaveAttribute('data-interaction-mode', 'pick');
    await sourceA.evaluate(body => body.ownerDocument.defaultView!.scrollTo(0, 0));
    await expect.poll(async () => (await sourceA.evaluate(readScroll)).top).toBe(0);
    // Allow the fixture's documented 80 ms scroll-intent debounce and iframe
    // animation frames to settle before checking the *absence* of cross-scroll.
    await page.waitForTimeout(250);
    expect((await sourceB.evaluate(readScroll)).top).toBeGreaterThan(30);
    await sourceB.evaluate((body, max) => body.ownerDocument.defaultView!.scrollTo(0, max), bHeight.max);
    await expect.poll(async () => (await sourceB.evaluate(readScroll)).top).toBeGreaterThan(30);
    await page.waitForTimeout(250);
    expect((await sourceA.evaluate(readScroll)).top).toBe(0);
  });

  test('does not reset Version A Pick-mode scroll when Version B changes application state', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(compareUrl);
    await expect(page.locator('main.comparison-shell')).toHaveAttribute('data-interaction-mode', 'pick');
    const sourceA = versionA(page).locator('body');
    const readScroll = (body: HTMLElement) => {
      const view = body.ownerDocument.defaultView!;
      return {
        y: view.scrollY,
        maxY: Math.max(0, body.ownerDocument.documentElement.scrollHeight - view.innerHeight)
      };
    };

    // Scroll A locally in Pick mode, without changing the shared parent scroll
    // context. This has to survive an unrelated B catalogue interaction.
    await expect(versionA(page).getByRole('complementary', { name: 'Category sidebar' })).toBeVisible();
    const height = await sourceA.evaluate(readScroll);
    expect(height.maxY).toBeGreaterThan(100);
    await sourceA.evaluate((body, maxY) => {
      body.ownerDocument.defaultView!.scrollTo(0, Math.round(maxY * 0.6));
    }, height.maxY);
    await expect.poll(async () => (await sourceA.evaluate(readScroll)).y).toBeGreaterThan(40);
    await page.waitForTimeout(250);
    const before = (await sourceA.evaluate(readScroll)).y;
    expect(before).toBeGreaterThan(40);

    // The actual B app changes shared product/Quick View context. A must receive
    // that app-state update without replaying the stale shared scroll ratio.
    await versionB(page).getByRole('button', { name: 'Quick view Arc Headphones', exact: true }).press('Enter');
    await expect(versionB(page).getByRole('dialog', { name: 'Arc Headphones quick view' })).toBeVisible();
    await expect(page.locator('main.comparison-shell')).toHaveAttribute('data-context-quick-view', 'true');
    await page.waitForTimeout(250);
    const after = (await sourceA.evaluate(readScroll)).y;
    // Large reset toward zero is a real failure; allow small viewport rounding.
    expect(after).toBeGreaterThan(before * 0.8);
  });

  test('mobile keeps one preview visible and exposes evidence from the compact action island', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(compareUrl);
    await expect(page.getByRole('button', { name: 'Version A', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Version B', exact: true }).click();
    await expect(page.getByTitle('Version B live application')).toBeVisible();

    await setTryMode(page);
    const arcLauncher = versionB(page).getByRole('button', { name: 'Quick view Arc Headphones', exact: true });
    await arcLauncher.press('Enter');
    await expect(versionB(page).getByRole('dialog', { name: 'Arc Headphones quick view' })).toBeVisible();
    await versionB(page).getByRole('button', { name: 'Close quick view' }).click();
    await setPickMode(page);
    await keepQuickView(page, 'Arc Headphones');

    // A changing iframe scroll position must not unmount a selectable overlay
    // between scrolling Task Lamp into view and a real pointer click.
    const lampRegion = page.locator('.ums-selection-region[data-ums-scope="product-quick-view:p-103"]');
    await expect(lampRegion).toHaveCount(1);
    const beforeScroll = await lampRegion.elementHandle();
    expect(beforeScroll).not.toBeNull();
    await versionB(page).getByRole('heading', { name: 'Task Lamp' })
      .locator('xpath=ancestor::article')
      .evaluate(element => element.scrollIntoView({ block: 'center' }));
    await expect(lampRegion).toBeVisible();
    expect(await lampRegion.evaluate((element, original) => element === original, beforeScroll)).toBe(true);
    await page.getByRole('button', { name: 'Keep Quick View on Task Lamp from Version B' }).click();
    await expect(page.getByRole('button', { name: 'Remove Quick View on Task Lamp' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Review 2 selected parts' }).click();
    await page.getByRole('menuitem', { name: 'Inspect Quick View · Task Lamp' }).click();
    await expect(page.getByRole('dialog', { name: 'Quick View · Task Lamp' })).toBeVisible();
    await page.keyboard.press('Escape');

    await versionB(page).getByRole('heading', { name: 'Arc Headphones' }).locator('xpath=ancestor::article').evaluate(element => element.scrollIntoView({ block: 'center' }));
    await page.getByRole('button', { name: 'Remove Quick View on Arc Headphones' }).click();
    await page.getByRole('button', { name: /Combine 1 part/ }).click();
    await expect(combined(page).getByRole('button', { name: 'Quick view' })).toHaveCount(1);
    await cardHasQuickView(combined(page), 'Task Lamp', true);
    await page.getByRole('button', { name: 'Compare again' }).click();
    await expect(page.getByRole('button', { name: 'Version B', exact: true })).toBeVisible();
    await noOverflow(page);
  });
});
