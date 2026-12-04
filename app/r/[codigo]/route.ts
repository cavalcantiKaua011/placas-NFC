import { NextResponse, type NextRequest } from 'next/server';
import { resolverCodigo } from '@/lib/redirect';
import { normalizarCodigo } from '@/lib/codigo';
import { isDemo } from '@/lib/env';
import { MENSAGENS_ESTADO, paginaEstadoHtml } from '@/lib/pagina-estado';

export const dynamic = 'force-dynamic';
// O estado da plaquinha vem sempre do banco: nenhuma consulta pode sair do cache de dados.
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/** Nenhum navegador, CDN ou proxy pode guardar a resposta: o estado vem do banco a cada leitura. */
function semCache<T extends Response>(res: T): T {
  res.headers.set('Cache-Control', 'private, no-store, no-cache, max-age=0, must-revalidate');
  res.headers.set('CDN-Cache-Control', 'no-store');
  res.headers.set('Pragma', 'no-cache');
  res.headers.set('Expires', '0');
  res.headers.set('X-Robots-Tag', 'noindex');
  return res;
}

/**
 * Rota pública do QR Code / NFC: /r/CODIGO
 * - Não usa cookie, sessão, localStorage nem nada do aparelho: só o código da URL e o banco.
 * - O destino vem SEMPRE do banco (nunca da URL), então não há redirecionamento aberto.
 * - Não expõe dados do cliente: o visitante só recebe o redirecionamento ou uma página de estado.
 * - A página de estado é servida neste mesmo endereço (sem redirecionar para outra URL).
 */
export async function GET(request: NextRequest, props: { params: Promise<{ codigo: string }> }) {
  const params = await props.params;
  let bruto = params.codigo;
  try {
    bruto = decodeURIComponent(params.codigo);
  } catch {
    /* mantém o valor original */
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip');
  const resultado = await resolverCodigo(bruto, { ip: ip ?? null, userAgent: request.headers.get('user-agent') });

  if (resultado.tipo === 'redirecionar') {
    if (isDemo()) {
      // Na demonstração não saímos do site: mostramos para onde a plaquinha levaria.
      const url = new URL(`/r/${encodeURIComponent(bruto.toUpperCase())}/demo`, request.url);
      return semCache(NextResponse.redirect(url, 302));
    }
    return semCache(NextResponse.redirect(resultado.url, 302));
  }

  return semCache(
    new NextResponse(paginaEstadoHtml(resultado.motivo, normalizarCodigo(bruto)), {
      status: MENSAGENS_ESTADO[resultado.motivo].http,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }),
  );
}
