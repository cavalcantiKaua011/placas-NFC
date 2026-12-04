import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileDown, XCircle } from 'lucide-react';
import { paginaAdmin } from '@/lib/auth';
import { formatDateTime, formatNumber } from '@/lib/format';
import { FORMATO_ALVO_CM, LAYOUT, LAYOUT_NO_FORMATO_ALVO, MEDIDAS, nomeDaArte, planejar } from '@/lib/pptx/plano';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoteBadge } from '@/components/painel/LoteBadge';
import { AcoesLote } from '@/components/painel/AcoesLote';
import { ExportarPptx } from '@/components/painel/ExportarPptx';

export const metadata = { title: 'Lote de produção' };
export const dynamic = 'force-dynamic';

function Linha({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-label="OK" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-label="Falhou" />}
      <span>{children}</span>
    </li>
  );
}

export default async function LotePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { repo } = await paginaAdmin();
  if (!/^[\w-]{1,64}$/.test(params.id)) notFound();
  const lote = await repo.obterLote(params.id);
  if (!lote) notFound();
  const [unidades, exportacoes] = await Promise.all([repo.plaquinhasDoLote(lote.id), repo.listarExportacoes(lote.id)]);

  // Conferência antes de exportar, medida nas unidades que estão no banco.
  const codigos = new Set(unidades.map((u) => u.codigo_publico));
  const porArte = lote.distribuicao.map((d) => ({ ...d, real: unidades.filter((u) => u.arte === d.arte).length }));
  const quantidadeOk = unidades.length === lote.quantidade;
  const unicosOk = codigos.size === unidades.length;
  const artesOk = porArte.every((a) => a.real === a.quantidade) && unidades.every((u) => u.arte);
  const integro = quantidadeOk && unicosOk && artesOk;
  const plano = planejar(lote.distribuicao);

  return (
    <>
      <Link href="/painel/lotes" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-zinc-200">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Lotes de produção
      </Link>

      <div className="mb-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight text-zinc-50">{lote.codigo}</h1>
          <LoteBadge status={lote.status} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {formatNumber(lote.quantidade)} plaquinhas · criado em {formatDateTime(lote.criado_em)}
          {lote.observacoes ? ` · ${lote.observacoes}` : ''}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Conferência antes de exportar" description="Medida nas unidades gravadas no banco para este lote.">
            <ul className="space-y-1.5 text-sm text-zinc-200">
              <Linha ok={quantidadeOk}>
                {formatNumber(lote.quantidade)} solicitadas · {formatNumber(unidades.length)} geradas
              </Linha>
              <Linha ok={unicosOk}>
                {formatNumber(codigos.size)} identificadores únicos = {formatNumber(codigos.size)} QR Codes únicos
              </Linha>
              <Linha ok={artesOk}>
                Por modelo: {porArte.map((a) => `${nomeDaArte(a.arte)} ${a.real}${a.real !== a.quantidade ? ` (pedido: ${a.quantidade})` : ''}`).join(' · ')}
              </Linha>
              <Linha ok={unicosOk}>{unicosOk ? 'Nenhuma duplicidade' : 'Há códigos repetidos neste lote'}</Linha>
              <Linha ok>{formatNumber(plano.slides)} páginas no PowerPoint, uma arte por página</Linha>
              <Linha ok={LAYOUT_NO_FORMATO_ALVO}>
                Dimensão física configurada: {MEDIDAS.cartaoCm} × {MEDIDAS.cartaoCm} cm ({LAYOUT.descricao}); padrão do lote:{' '}
                {lote.formato_cm} × {lote.formato_cm} cm
              </Linha>
            </ul>

            {!LAYOUT_NO_FORMATO_ALVO && (
              <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  O modelo de arte de {FORMATO_ALVO_CM} × {FORMATO_ALVO_CM} cm ainda não foi integrado. O arquivo abaixo sai com a arte
                  anterior, marcado como <strong>conferência, não enviar</strong>. Os códigos do lote já estão reservados: quando o
                  modelo novo entrar, é só exportar de novo, com os mesmos {formatNumber(lote.quantidade)} códigos.
                </span>
              </p>
            )}

            <div className="mt-5 border-t border-line pt-5">
              {lote.status === 'cancelado' ? (
                <p className="text-sm text-muted">Lote cancelado: exportação bloqueada.</p>
              ) : (
                <>
                  <ExportarPptx pedido={{ loteId: lote.id }} podeGerar={integro} rotulo={exportacoes.length ? 'Exportar de novo (mesmos códigos)' : 'Gerar PowerPoint do lote'} />
                  <p className="hint">
                    Exportar de novo nunca cria códigos: o arquivo sempre traz as mesmas {formatNumber(lote.quantidade)} unidades deste lote.
                  </p>
                </>
              )}
              {!integro && (
                <p role="alert" className="mt-2 text-sm text-red-300">Exportação bloqueada: a conferência acima falhou. Não produza este lote.</p>
              )}
            </div>
          </Card>

          <Card
            title={`Identificadores (${formatNumber(unidades.length)})`}
            bodyClassName=""
            actions={
              <a href={`/painel/lotes/${lote.id}/codigos`} className="flex items-center gap-1 text-xs text-muted hover:text-zinc-200">
                <FileDown className="h-3.5 w-3.5" aria-hidden /> Baixar lista (CSV)
              </a>
            }
          >
            <div className="max-h-[32rem] overflow-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Unidades do lote</caption>
                <thead className="sticky top-0 bg-panel">
                  <tr className="table-head">
                    <th scope="col" className="px-4 py-2.5 font-medium">Código</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Arte</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">NFC</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Cliente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {unidades.map((u) => (
                    <tr key={u.id} className="hover:bg-zinc-900/60">
                      <td className="px-4 py-2">
                        <Link href={`/painel/plaquinhas/${u.id}`} className="font-mono text-[13px] text-zinc-100 hover:text-accent">
                          {u.codigo_publico}
                        </Link>
                        <span className="ml-2 font-mono text-[11px] text-zinc-500">{u.codigo}</span>
                      </td>
                      <td className="px-4 py-2 text-muted">{nomeDaArte(u.arte)}</td>
                      <td className="px-4 py-2 text-xs">
                        {u.nfc_gravado_em ? <span className="text-emerald-300">Gravado{u.nfc_verificado ? ' ✓' : ''}</span> : <span className="text-amber-300">Pendente</span>}
                      </td>
                      <td className="px-4 py-2"><StatusBadge status={u.status} short /></td>
                      <td className="max-w-[180px] truncate px-4 py-2 text-muted">{u.nome_empresa ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Situação das unidades">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {(
                [
                  ['Identidade criada', unidades.length],
                  ['NFC pendente', unidades.length - lote.nfc_gravadas],
                  ['NFC gravado', lote.nfc_gravadas],
                  ['Com cliente', lote.vinculadas],
                  ['Ativas', lote.ativas],
                  ['Em estoque', unidades.filter((u) => !u.cliente_id).length],
                ] as const
              ).map(([l, n]) => (
                <div key={l}>
                  <dt className="text-xs text-muted">{l}</dt>
                  <dd className="mt-0.5 text-xl font-semibold tabular-nums text-zinc-50">{formatNumber(n)}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card title="Andamento do lote">
            <AcoesLote id={lote.id} codigo={lote.codigo} status={lote.status} exportado={exportacoes.length > 0} nfcPendentes={unidades.length - lote.nfc_gravadas} />
          </Card>

          <Card title="Histórico de exportações" bodyClassName="">
            {exportacoes.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-muted">Nenhum arquivo gerado ainda.</p>
            ) : (
              <ol className="divide-y divide-line">
                {exportacoes.map((e) => (
                  <li key={e.id} className="px-5 py-3 text-sm">
                    <p className="break-all font-mono text-xs text-zinc-200">{e.arquivo_nome}</p>
                    <p className="mt-1 text-xs text-muted">
                      {formatDateTime(e.criado_em)} · {formatNumber(e.unidades)} un. · {e.paginas} pág. · {e.cartao_cm} cm ·{' '}
                      <span className={e.aprovado ? 'text-emerald-300' : 'text-amber-300'}>{e.aprovado ? 'aprovado' : 'conferência'}</span>
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-600" title="SHA-256 do arquivo">{e.sha256.slice(0, 24)}…</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
