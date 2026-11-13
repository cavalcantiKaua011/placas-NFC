'use client';

import { useState } from 'react';
import { AlertTriangle, Presentation } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { LIMITE_UNIDADES, distribuirIgualmente, planejar, validarDistribuicao, type Distribuicao } from '@/lib/pptx/plano';
import { formatNumber } from '@/lib/format';
import { DistribuicaoArtes } from './DistribuicaoArtes';
import { ExportarPptx } from './ExportarPptx';

/**
 * Reimpressão avulsa das plaquinhas marcadas na lista. Cada plaquinha entra UMA vez no
 * arquivo. Para produzir estoque novo, o caminho é "Lotes de produção".
 */
export function GerarPptxDialog({
  open,
  onClose,
  selecionadas,
  comArteDeLote,
}: {
  open: boolean;
  onClose: () => void;
  selecionadas: string[];
  /** Quantas das selecionadas já têm arte definida pelo lote (essas mantêm a arte). */
  comArteDeLote: number;
}) {
  const livres = selecionadas.length - comArteDeLote;
  const [dist, setDist] = useState<Distribuicao[]>(() => distribuirIgualmente(livres, ['google_azul']));
  const v = validarDistribuicao(Math.max(livres, 1), livres ? dist : [{ arte: 'google_azul', quantidade: 1 }]);
  const plano = planejar(v.limpa);
  const acimaDoLimite = selecionadas.length > LIMITE_UNIDADES;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Reimprimir plaquinhas selecionadas"
      description="Cada plaquinha entra uma única vez no arquivo, com o seu próprio QR Code."
      size="lg"
    >
      <div className="space-y-5">
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Estas {formatNumber(selecionadas.length)} plaquinhas já existem. Se alguma já foi impressa, imprimir de novo cria{' '}
            <strong>duas placas físicas com o mesmo código</strong>. Use só para repor uma placa danificada ou perdida.
          </span>
        </p>

        {livres > 0 && <DistribuicaoArtes total={livres} valor={dist} onChange={setDist} />}
        {comArteDeLote > 0 && (
          <p className="text-xs text-muted">
            {formatNumber(comArteDeLote)} da seleção pertence(m) a lotes e mantêm a arte definida no lote.
          </p>
        )}

        <dl className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-bg p-3 text-sm">
          <div>
            <dt className="text-xs text-muted">Unidades no arquivo</dt>
            <dd className="text-xl font-semibold tabular-nums text-zinc-50">{formatNumber(selecionadas.length)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Páginas (sem as de lote)</dt>
            <dd className="text-xl font-semibold tabular-nums text-zinc-50">{formatNumber(livres ? plano.slides : 0)}</dd>
          </div>
        </dl>

        {acimaDoLimite && (
          <p role="alert" className="text-sm text-amber-300">Máximo de {LIMITE_UNIDADES} unidades por arquivo. Selecione menos.</p>
        )}

        <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-start sm:justify-between">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Fechar
          </button>
          <ExportarPptx
            pedido={{ ids: selecionadas, distribuicao: livres ? v.limpa : [] }}
            podeGerar={selecionadas.length > 0 && !acimaDoLimite && (livres === 0 || v.ok)}
            rotulo="Gerar arquivo de reimpressão"
          />
        </div>
      </div>
    </Dialog>
  );
}

export function BotaoGerarPptx({ onClick, quantidade }: { onClick: () => void; quantidade: number }) {
  return (
    <button type="button" className="btn-secondary" onClick={onClick} disabled={!quantidade}>
      <Presentation className="h-4 w-4" aria-hidden />
      Reimprimir selecionadas{quantidade ? ` (${quantidade})` : ''}
    </button>
  );
}
