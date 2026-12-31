import { preview } from 'vite';
import type { Page } from 'puppeteer';
import type { AddressInfo } from 'node:net';
import type { LocalPrintPayload } from '../../src/services/localPrintPayload';

export async function openLocalPrint(page: Page, payload: LocalPrintPayload): Promise<() => Promise<void>> {
  const local = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0, strictPort: true }, build: { outDir: 'dist' } });
  const close = async () => { await new Promise<void>((resolve, reject) => local.httpServer.close(e => e ? reject(e) : resolve())); };
  try {
    const addr = local.httpServer.address() as AddressInfo;
    const origin = 'http://127.0.0.1:' + addr.port;
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = request.url();
      if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) void request.continue();
      else void request.abort();
    });
    await page.evaluateOnNewDocument((data, allowedOrigin) => {
      if (location.origin === allowedOrigin && window.top === window) Object.defineProperty(window, '__RVM_LOCAL_PRINT__', { value: data, configurable: false, writable: false });
    }, payload, origin);
    const query = new URLSearchParams({ portal: payload.kind, [payload.kind === 's89-print' ? 'partId' : 'weekId']: payload.target });
    await page.goto(origin + '/?' + query.toString(), { waitUntil: 'networkidle0', timeout: 30000 });
    return close;
  } catch (error) { await close(); throw error; }
}
