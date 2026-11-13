'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useFormState } from 'react-dom';
import { Plus } from 'lucide-react';
import { criarLote, type ResultadoLote } from '@/app/painel/actions';
import { Dialog } from '@/components/ui/Dialog';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { FormMessage } from '@/components/ui/FormMessage';
import { formatNumber } from '@/lib/format';
import { FORMATO_ALVO_CM, LIMITE_UNIDADES, distribuirIgualmente, planejar, validarDistribuicao, type Distribuicao } from '@/lib/pptx/plano';
import { DistribuicaoArtes } from './DistribuicaoArtes';

const novaChave = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `lote-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

export function NovoLoteDialog({ label = 'Novo lote' }: { label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [total, setTotal] = useState(300);
  const [dist, setDist] = useState<Distribuicao[]>(() => distribuirIgualmente(300));
  // A chave identifica ESTE pedido: reenviar (duplo clique, rede caiu) devolve o mesmo lote.
  const [chave, setChave] = useState('');
  const [state, action] = useFormState<ResultadoLote, FormData>(criarLote, {});

  useEffect(() => {
    if (state.ok && state.loteId) router.push(`/painel/lotes/${state.loteId}`);
  }, [state, router]);

  const v = validarDistribuicao(total, dist);
  const plano = planejar(v.limpa);

  return (
    <>
      <button
        type="button"
        className="btn-accent"
        onClick={() => {
          setChave(novaChave());
          setOpen(true);
        }}
      >
        <Plus className="h-4 w-4" aria-hidden /> {label}
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title="Novo lote de produção"
        description={`Cria as plaquinhas sem cliente, cada uma com código, link permanente e QR Code próprios. Formato de impressão: ${FORMATO_ALVO_CM} × ${FORMATO_ALVO_CM} cm.`}
      >
        <form action={action} className="space-y-5">
          <input type="hidden" name="chave" value={chave} />
          <input type="hidden" name="distribuicao" value={JSON.stringify(v.limpa)} />

          <div>
            <label className="label" htmlFor="lote-quantidade">Quantidade total de plaquinhas</label>
            <input
              id="lote-quantidade"
              name="quantidade"
              type="number"
              inputMode="numeric"
              min={1}
              max={LIMITE_UNIDADES}
              step={1}
              required
              value={total || ''}
              onChange={(e) => {
                const n = Math.max(0, Math.floor(Number(e.target.value)) || 0);
                setTotal(n);
                // Mantém as artes escolhidas e redistribui o novo total entre elas.
                const usadas = dist.filter((d) => d.quantidade > 0).map((d) => d.arte);
                setDist(distribuirIgualmente(n, usadas.length ? usadas : undefined));
              }}
              className="input max-w-[10rem] tabular-nums"
            />
            <p className="hint">Até {LIMITE_UNIDADES} por lote. Cada unidade recebe um código diferente.</p>
          </div>

          <DistribuicaoArtes total={total} valor={dist} onChange={setDist} />

          <div>
            <label className="label" htmlFor="lote-obs">
              Observações <span className="font-normal text-zinc-500">(opcional)</span>
            </label>
            <input id="lote-obs" name="observacoes" className="input" maxLength={500} placeholder="Ex.: pedido da gráfica de novembro" />
          </div>

          <dl className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-bg p-3 text-sm">
            {(
              [
                ['Plaquinhas', plano.unidades],
                ['Códigos e QR Codes', plano.unidades],
                ['Páginas no PowerPoint', plano.slides],
              ] as const
            ).map(([l, n]) => (
              <div key={l}>
                <dt className="text-xs text-muted">{l}</dt>
                <dd className="text-xl font-semibold tabular-nums text-zinc-50">{formatNumber(n)}</dd>
              </div>
            ))}
          </dl>

          <FormMessage state={state} />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Fechar
            </button>
            <SubmitButton className="btn-accent" disabled={!v.ok || !chave}>
              Criar lote de {formatNumber(total)}
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}
