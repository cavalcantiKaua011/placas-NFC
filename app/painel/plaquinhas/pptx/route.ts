import { NextResponse, type NextRequest } from 'next/server';
import { obterSessao } from '@/lib/auth';
import { getSiteUrl, siteUrlConfigurada } from '@/lib/site';
import { ErroDeNegocio } from '@/lib/data/repo';
import { ErroGeracao } from '@/lib/pptx/gerar';
import { exportarAvulsas, exportarLote, type ArquivoImpressao } from '@/lib/pptx/exportar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

interface Pedido {
  loteId?: unknown;
  ids?: unknown;
  distribuicao?: unknown;
}

const erro = (status: number, mensagem: string) => NextResponse.json({ error: mensagem }, { status });

/**
 * Gera o PowerPoint de produção. Não cria códigos nem altera plaquinhas ou destinos:
 * - { loteId }: arquivo do lote (sempre as mesmas unidades; a exportação fica registrada);
 * - { ids, distribuicao }: reimpressão avulsa, cada plaquinha uma única vez.
 * O arquivo só é devolvido depois de conferido (lib/pptx/verificar.ts).
 */
export async function POST(request: NextRequest) {
  // Mesma origem (defesa extra além do cookie SameSite)
  const origem = request.headers.get('origin');
  if (origem && new URL(origem).host !== request.headers.get('host')) return erro(403, 'Origem não permitida.');

  const sessao = await obterSessao();
  if (sessao.estado !== 'admin') return erro(401, 'Sessão expirada ou sem permissão. Entre novamente.');
  const { repo, demo } = sessao;

  if (!demo && !siteUrlConfigurada()) {
    return erro(
      400,
      'Defina NEXT_PUBLIC_SITE_URL com o domínio definitivo antes de gerar arquivos para impressão (o domínio vai dentro do QR Code).',
    );
  }

  let pedido: Pedido;
  try {
    pedido = await request.json();
  } catch {
    return erro(400, 'Pedido inválido.');
  }

  const base = await getSiteUrl();
  let arquivo: ArquivoImpressao;
  try {
    if (typeof pedido.loteId === 'string' && /^[\w-]{1,64}$/.test(pedido.loteId)) {
      arquivo = await exportarLote(repo, pedido.loteId, base, demo);
    } else if (Array.isArray(pedido.ids)) {
      const ids = pedido.ids.filter((v): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v));
      const distribuicao = (Array.isArray(pedido.distribuicao) ? pedido.distribuicao : []).map((d) => ({
        arte: String((d as { arte?: unknown })?.arte ?? ''),
        quantidade: Number((d as { quantidade?: unknown })?.quantidade),
      }));
      arquivo = await exportarAvulsas(repo, ids, distribuicao, base, demo);
    } else {
      return erro(400, 'Informe o lote ou as plaquinhas.');
    }
  } catch (e) {
    if (e instanceof ErroGeracao || e instanceof ErroDeNegocio) return erro(400, e.message);
    console.error('[pptx] geração', e);
    return erro(500, 'Falha ao gerar o PowerPoint. Nenhum código novo foi emitido; tente exportar de novo.');
  }

  return new NextResponse(Buffer.from(arquivo.bytes), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'Content-Disposition': `attachment; filename="${arquivo.nome}"`,
      'Cache-Control': 'no-store',
      'X-Conferencia': encodeURIComponent(JSON.stringify(arquivo.conferencia)),
    },
  });
}
