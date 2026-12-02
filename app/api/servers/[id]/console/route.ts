import { NextRequest } from 'next/server';
import { handle } from '@/lib/guards';
import { requireServer } from '@/lib/servers';
import { readConsole } from '@/lib/views';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return handle(req, async () => {
    const { id } = await ctx.params;
    const rec = await requireServer(id);
    return readConsole(rec);
  });
}
