import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  test as base,
  expect,
  type Page,
  type BrowserContext,
  type BrowserContextOptions,
  type APIResponse,
} from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import type { RequestDetail } from "../../src/lib/workflow";

type Actor = (options?: BrowserContextOptions) => Promise<Page>;

// A separate cookie jar (including any signed-in workspace) for each actor.
export const test = base.extend<{ actor: Actor }>({
  actor: async ({ browser, baseURL }, provide) => {
    const contexts: BrowserContext[] = [];
    try {
      await provide(async (options = {}) => {
        const context = await browser.newContext({ baseURL, ...options });
        contexts.push(context);
        return context.newPage();
      });
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  },
});

type Upload = { name: string; mimeType: string; buffer: Buffer };
type Fields = Record<string, string | number | boolean | Upload>;

export const artwork = (version: 1 | 2) => `fixtures/tide-${version}.jpg`;
export const reference = "fixtures/kandy-1.jpg";
export const sha256 = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

export async function checkPdf(buffer: Buffer) {
  expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
  const pdf = await PDFDocument.load(buffer);
  expect(pdf.getPageCount()).toBeGreaterThan(0);
}

export async function checkDownload(
  page: Page,
  url: string,
  expectedPath: string,
) {
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  const checksum = sha256(await readFile(expectedPath));
  expect(sha256(await response.body())).toBe(checksum);
  return checksum;
}

export async function fitsViewport(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      {
        message: `Page overflows the viewport at ${page.viewportSize()?.width}px`,
      },
    )
    .toBeLessThanOrEqual(1);
}

export function post(page: Page, path: string, multipart: Fields) {
  return page.request.post("/api/" + path, {
    headers: { "X-Nexus": "1", Origin: new URL(page.url()).origin },
    multipart,
  });
}

export async function denied(response: APIResponse, ...expected: number[]) {
  expect(expected, `${response.url()} returned ${response.status()}`).toContain(
    response.status(),
  );
}

export async function details(
  page: Page,
  scope: { id: string } | { token: string },
): Promise<RequestDetail> {
  const result = await post(page, "workflow/detail", scope);
  expect(result.status()).toBe(200);
  return result.json();
}
