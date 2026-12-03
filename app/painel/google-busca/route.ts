import { NextResponse, type NextRequest } from 'next/server';
import { obterSessao } from '@/lib/auth';
import { googleMapsChave, isDemo } from '@/lib/env';
import { buscarExemplos, buscarNoGoogle, GoogleIndisponivel } from '@/lib/google-lugares';

export const dynamic = 'force-dynamic';

const json = (corpo: object, status = 200) => NextResponse.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } });

/** Busca de comércios para o campo de destino. Somente administrador. */
export async function GET(request: NextRequest) {
  const sessao = await obterSessao();
  if (sessao.estado !== 'admin') return json({ error: 'Sessão expirada ou sem permissão.' }, 401);

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  if (q.length < 3) return json({ lugares: [], exemplo: false });

  const chave = googleMapsChave();
  // A demonstração não tem senha: publicada, nunca consome a cota do Google.
  if (isDemo() && chave && process.env.VERCEL) return json({ lugares: buscarExemplos(q), exemplo: true });
  if (!chave) return json({ semChave: true });
  try {
    return json({ lugares: await buscarNoGoogle(q, chave), exemplo: false });
  } catch (e) {
    if (e instanceof GoogleIndisponivel) return json({ error: e.message }, 502);
    throw e;
  }
}
