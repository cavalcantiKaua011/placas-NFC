import type { LoteStatus } from '@/lib/types';

export const LOTE_STATUS_LABEL: Record<LoteStatus, string> = {
  gerado: 'Gerado',
  exportado: 'Arquivo exportado',
  enviado: 'Enviado à gráfica',
  recebido: 'Recebido',
  cancelado: 'Cancelado',
};

const ESTILO: Record<LoteStatus, string> = {
  gerado: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  exportado: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  enviado: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  recebido: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  cancelado: 'border-zinc-600/50 bg-zinc-700/20 text-zinc-400',
};

export function LoteBadge({ status }: { status: LoteStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${ESTILO[status]}`}>
      {LOTE_STATUS_LABEL[status]}
    </span>
  );
}
