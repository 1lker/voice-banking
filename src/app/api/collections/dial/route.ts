import { atLocalTime } from '@/platform/collections/compliance';
import { placeOutbound } from '@/platform/collections/outbound';
import { getAdapter } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/**
 * Place an outbound collections call. Pre-dial checks run in code first; a
 * blocked call never rings. A waiting /call?mode=outbound screen picks up a
 * ringing call within ~1.5 s.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    bankId?: string;
    customerId?: string;
    lang?: string;
    at?: string;
  };
  if (!body.bankId || !body.customerId)
    return Response.json({ error: 'bankId and customerId are required' }, { status: 400 });
  try {
    const c = await getAdapter(body.bankId).collections?.getCase(body.customerId);
    const at =
      body.at && /^\d{2}:\d{2}$/.test(body.at) && c ? atLocalTime(body.at, c.timezone) : undefined;
    const job = await placeOutbound({
      bankId: body.bankId,
      customerId: body.customerId,
      lang: body.lang === 'en' || body.lang === 'tr' ? body.lang : undefined,
      at
    });
    return Response.json({ job }, { status: job.status === 'blocked' ? 409 : 200 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
