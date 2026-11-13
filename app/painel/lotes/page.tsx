import Link from 'next/link';
import { ChevronRight, Layers } from 'lucide-react';
import { paginaAdmin } from '@/lib/auth';
import { ErroDeNegocio } from '@/lib/data/repo';
import { formatDateTime, formatNumber } from '@/lib/format';
import { nomeDaArte } from '@/lib/pptx/plano';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { NovoLoteDialog } from '@/components/painel/NovoLoteDialog';
import { LoteBadge } from '@/components/painel/LoteBadge';
import type { Lote } from '@/lib/types';

export const metadata = { title: 'Lotes de produção' };
export const dynamic = 'force-dynamic';

export default async function LotesPage() {
  const { repo } = await paginaAdmin();
  let lotes: Lote[] = [];
  let aviso: string | null = null;
  try {
    lotes = await repo.listarLotes();
  } catch (e) {
    if (!(e instanceof ErroDeNegocio)) throw e;
    aviso = e.message;
  }

  return (
    <>
      <PageHeader
        title="Lotes de produção"
        description="Cada lote cria plaquinhas novas, sem cliente, com código e QR Code próprios, prontas para a gráfica."
        actions={aviso ? undefined : <NovoLoteDialog />}
      />

      {aviso ? (
        <p role="alert" className="card p-5 text-sm text-amber-300">{aviso}</p>
      ) : lotes.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Nenhum lote criado"
          description="Informe quantas plaquinhas quer produzir e quantas de cada arte. O sistema gera os códigos, confere se há repetição e monta o PowerPoint para a gráfica."
          action={<NovoLoteDialog label="Criar primeiro lote" />}
        />
      ) : (
        <ul className="space-y-2">
          {lotes.map((l) => (
            <li key={l.id}>
              <Link href={`/painel/lotes/${l.id}`} className="card flex items-center gap-4 p-4 transition hover:border-zinc-600">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-zinc-50">{l.codigo}</span>
                    <LoteBadge status={l.status} />
                    <span className="text-xs text-muted">{formatDateTime(l.criado_em)}</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-zinc-300">
                    {formatNumber(l.quantidade)} plaquinhas · {l.distribuicao.map((d) => `${nomeDaArte(d.arte)} ${d.quantidade}`).join(' · ')}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    NFC gravado em {formatNumber(l.nfc_gravadas)} · {formatNumber(l.vinculadas)} com cliente · {formatNumber(l.ativas)} ativas ·{' '}
                    {l.exportacoes ? `${l.exportacoes} exportação(ões)` : 'ainda não exportado'}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
