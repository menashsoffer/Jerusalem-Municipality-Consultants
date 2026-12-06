// Renders the mockup at the viewports of the screen checks (playwright.config.ts).
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium, devices } from '@playwright/test';

import type { Device } from './design-compare-paths.ts';
import { mockupSnapshot } from './design-compare-root.ts';

const CONTEXTS = {
  phone: { ...devices['Pixel 7'], deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1280, height: 800 } },
} as const;

/** The accessibility snapshot (YAML text) of the mockup file, per device. */
export async function snapshots(file: string, deviceList: readonly Device[]) {
  const browser = await chromium.launch();
  const out: Partial<Record<Device, string>> = {};
  try {
    for (const device of deviceList) {
      const context = await browser.newContext(CONTEXTS[device]);
      const page = await context.newPage();
      await page.goto(pathToFileURL(resolve(file)).href);
      out[device] = await mockupSnapshot(page);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return out;
}
