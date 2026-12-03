import { NextResponse, type NextRequest } from 'next/server';
import { obterSessao } from '@/lib/auth';
import { ehLinkCurtoMaps } from '@/lib/google-link';
import { resolverLinkCurto } from '@/lib/google-link-curto';

export const dynamic = 'force-dynamic';

const json = (corpo: object, status = 200) => NextResponse.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } });

/** Descobre o comércio de um link curto (maps.app.goo.gl). Somente administrador. */
export async function GET(request: NextRequest) {
  const sessao = await obterSessao();
  if (sessao.estado !== 'admin') return json({ error: 'Sessão expirada ou sem permissão.' }, 401);
  const link = (request.nextUrl.searchParams.get('link') ?? '').slice(0, 2048);
  if (!ehLinkCurtoMaps(link)) return json({ error: 'Link inválido.' }, 400);
  try {
    const placeId = await resolverLinkCurto(link);
    return placeId ? json({ placeId }) : json({ error: 'Não identifiquei o comércio neste link. Copie o link completo da barra de endereço do Maps.' });
  } catch {
    return json({ error: 'O Google não respondeu. Apague o link e cole de novo.' }, 502);
  }
}
