import { requireUser } from '@/lib/auth';
import { getScan, getScope, listResults } from '@/lib/data';
import { renderReport } from '@/lib/report';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  const scan = Number.isInteger(id) ? getScan(id) : undefined;
  if (!scan) return new Response('Not found', { status: 404 });
  const html = renderReport(scan, getScope(scan.scope_id), listResults(scan.id));
  const download = new URL(req.url).searchParams.has('download');
  const name = `secscan-report-${scan.id}-${scan.target_url.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9.-]+/g, '_').slice(0, 60)}.html`;
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cache-control': 'no-store',
      ...(download ? { 'content-disposition': `attachment; filename="${name}"` } : {}),
    },
  });
}
