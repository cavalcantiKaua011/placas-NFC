'use client';

import Image from 'next/image';
import { AlertTriangle, CheckCircle2, Equal } from 'lucide-react';
import { ARTES, distribuirIgualmente, validarDistribuicao, type Distribuicao } from '@/lib/pptx/plano';

/**
 * Quantas UNIDADES de cada arte. A soma tem de fechar com o total:
 * 50 da arte A = 50 plaquinhas diferentes, cada uma com o seu código.
 */
export function DistribuicaoArtes({
  total,
  valor,
  onChange,
}: {
  total: number;
  valor: Distribuicao[];
  onChange: (d: Distribuicao[]) => void;
}) {
  const qtd = (arte: string) => valor.find((d) => d.arte === arte)?.quantidade ?? 0;
  const v = validarDistribuicao(total, valor);
  const usadas = ARTES.filter((a) => qtd(a.id) > 0).map((a) => a.id as string);

  const mudar = (arte: string, bruto: string) => {
    const n = bruto === '' ? 0 : Math.max(0, Math.floor(Number(bruto)) || 0);
    onChange(ARTES.map((a) => ({ arte: a.id, quantidade: a.id === arte ? n : qtd(a.id) })));
  };

  return (
    <fieldset>
      <div className="mb-2 flex items-center justify-between gap-2">
        <legend className="label mb-0">Unidades por arte</legend>
        <div className="flex gap-1">
          <button type="button" className="btn-ghost h-7 px-2 text-xs" onClick={() => onChange(distribuirIgualmente(total))} disabled={total < 1}>
            <Equal className="h-3.5 w-3.5" aria-hidden /> Dividir igual entre as 6
          </button>
          {usadas.length > 0 && usadas.length < ARTES.length && (
            <button
              type="button"
              className="btn-ghost h-7 px-2 text-xs"
              onClick={() => {
                const d = distribuirIgualmente(total, usadas);
                onChange(ARTES.map((a) => ({ arte: a.id, quantidade: d.find((x) => x.arte === a.id)?.quantidade ?? 0 })));
              }}
            >
              Dividir entre as {usadas.length} preenchidas
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ARTES.map((a) => (
          <label key={a.id} className={`flex items-center gap-3 rounded-lg border p-2 transition ${qtd(a.id) > 0 ? 'border-accent/50 bg-accent-soft' : 'border-line bg-bg'}`}>
            <Image src={`/artes/${a.id}.png`} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs text-zinc-300">{a.nome}</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={qtd(a.id) || ''}
                placeholder="0"
                onChange={(e) => mudar(a.id, e.target.value)}
                className="input mt-1 h-8 px-2 tabular-nums"
                aria-label={`Unidades da arte ${a.nome}`}
              />
            </span>
          </label>
        ))}
      </div>

      <p
        aria-live="polite"
        className={`mt-3 flex items-start gap-2 text-sm ${v.ok ? 'text-emerald-300' : 'text-amber-300'}`}
      >
        {v.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
        {v.ok ? `Fechado: ${v.soma} de ${total} unidades distribuídas.` : v.erros[0]}
      </p>
    </fieldset>
  );
}
