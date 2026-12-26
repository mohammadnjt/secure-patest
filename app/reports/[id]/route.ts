import { requireUser } from '@/lib/auth';
import { getScan, getScope, listResults } from '@/lib/data';
import { findBrowser, htmlToPdf, reportBrand } from '@/lib/pdf';
import { REPORT_CSP, renderReport } from '@/lib/report';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  const scan = Number.isInteger(id) ? getScan(id) : undefined;
  if (!scan) return new Response('Not found', { status: 404 });
  const html = renderReport(scan, getScope(scan.scope_id), listResults(scan.id), reportBrand());
  const download = new URL(req.url).searchParams.get('download');
  const name = `secscan-report-${scan.id}-${scan.target_url.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9.-]+/g, '_').slice(0, 60)}`;
  const headers = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };
  if (download === 'pdf') {
    const browser = findBrowser();
    if (!browser) return new Response('PDF export needs Chrome or Chromium on the server. Open the report and print it to PDF instead.', { status: 501, headers });
    try {
      const pdf = await htmlToPdf(browser, html);
      return new Response(new Uint8Array(pdf), {
        headers: { ...headers, 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${name}.pdf"` },
      });
    } catch (e) {
      console.error('PDF export failed:', e);
      return new Response('The PDF could not be created. Open the report and print it to PDF instead.', { status: 500, headers });
    }
  }
  return new Response(html, {
    headers: {
      ...headers,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': `${REPORT_CSP}; frame-ancestors 'none'`,
      ...(download ? { 'content-disposition': `attachment; filename="${name}.html"` } : {}),
    },
  });
}
