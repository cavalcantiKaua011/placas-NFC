import { NextResponse, type NextRequest } from 'next/server';
import { obterSessao } from '@/lib/auth';
import { getSiteUrl, urlPublica } from '@/lib/site';
import { nomeDaArte } from '@/lib/pptx/plano';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lista de códigos do lote em CSV (conferência com a gráfica e gravação NFC em série). */
export async function GET(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const sessao = await obterSessao();
  if (sessao.estado !== 'admin') return NextResponse.json({ error: 'Sessão expirada ou sem permissão.' }, { status: 401 });
  if (!/^[\w-]{1,64}$/.test(params.id)) return NextResponse.json({ error: 'Lote inválido.' }, { status: 400 });
  const lote = await sessao.repo.obterLote(params.id);
  if (!lote) return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 });

  const base = await getSiteUrl();
  const unidades = await sessao.repo.plaquinhasDoLote(lote.id);
  const linhas = [
    'lote;etiqueta;codigo;arte;url;nfc',
    ...unidades.map((u) =>
      [lote.codigo, u.codigo, u.codigo_publico, nomeDaArte(u.arte), urlPublica(base, u.codigo_publico), u.nfc_gravado_em ? 'gravado' : 'pendente'].join(';'),
    ),
  ];
  // BOM para o Excel abrir os acentos corretamente
  return new NextResponse('﻿' + linhas.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${lote.codigo}_codigos.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
