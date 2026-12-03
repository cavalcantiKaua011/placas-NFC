'use client';

import { useEffect, useState } from 'react';
import { ClipboardPaste, Loader2, MapPin } from 'lucide-react';
import type { Lugar } from '@/lib/types';

/** Pesquisa o comércio e devolve o escolhido. Espera a pessoa parar de digitar para economizar consultas. */
export function BuscaGoogle({ onEscolher, onColar }: { onEscolher: (l: Lugar) => void; onColar: (link: string) => void }) {
  const [q, setQ] = useState('');
  const [lugares, setLugares] = useState<Lugar[] | null>(null);
  const [exemplo, setExemplo] = useState(false);
  const [erro, setErro] = useState('');
  const [semChave, setSemChave] = useState(false);
  const [buscando, setBuscando] = useState(false);

  const [mapa, setMapa] = useState('');
  const termo = q.trim();

  // Só mostra o mapa quando a pessoa para de digitar.
  useEffect(() => {
    const t = setTimeout(() => setMapa(termo.length >= 3 ? termo : ''), 900);
    return () => clearTimeout(t);
  }, [termo]);

  async function colar() {
    try {
      const v = (await navigator.clipboard.readText()).trim();
      if (!v) throw new Error();
      setErro('');
      onColar(v.slice(0, 2048));
    } catch {
      setErro('O navegador não liberou a colagem. Use Ctrl+V no campo abaixo.');
    }
  }

  useEffect(() => {
    setLugares(null);
    setErro('');
    setBuscando(false);
    if (termo.length < 3 || semChave) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await fetch(`/painel/google-busca?q=${encodeURIComponent(termo)}`, { signal: ctrl.signal });
        const d = await r.json();
        if (ctrl.signal.aborted) return;
        if (d.error) setErro(d.error);
        else if (d.semChave) setSemChave(true);
        else {
          setLugares(d.lugares);
          setExemplo(d.exemplo);
        }
      } catch {
        if (!ctrl.signal.aborted) setErro('Não foi possível pesquisar. Recarregue a página ou cole o link abaixo.');
      }
      if (!ctrl.signal.aborted) setBuscando(false);
    }, 500);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [termo, semChave]);

  return (
    <div>
      <label className="label" htmlFor="busca-google">Pesquisar comércio no Google</label>
      <div className="relative">
        <input
          id="busca-google"
          className="input pr-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          placeholder="Nome do comércio e cidade"
          maxLength={120}
          autoComplete="off"
        />
        {buscando && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-zinc-400" aria-hidden />}
      </div>
      {mapa && (
        <iframe
          key={mapa}
          title="Google Maps"
          src={`https://www.google.com/maps?q=${encodeURIComponent(mapa)}&hl=pt-BR&output=embed`}
          className="mt-2 h-72 w-full rounded-lg border border-line"
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        />
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {termo.length >= 3 && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              window.open(
                `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(termo)}`,
                '_blank',
                'noopener,noreferrer,width=900,height=700',
              )
            }
          >
            <MapPin className="h-4 w-4" aria-hidden /> Abrir janela do Google Maps
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={colar}>
          <ClipboardPaste className="h-4 w-4" aria-hidden /> Colar link
        </button>
      </div>
      <p className="hint">Confira no mapa, abra a janela, copie o link do comércio e clique em Colar link.</p>
      <div aria-live="polite">
        {erro && <p className="mt-2 text-xs text-amber-300">{erro}</p>}
        {exemplo && lugares && <p className="mt-2 text-xs text-amber-300">Demonstração: resultados de exemplo, sem consultar o Google.</p>}
        {lugares?.length === 0 && <p className="hint">Nenhum comércio encontrado. Inclua a cidade ou cole o link abaixo.</p>}
        {lugares && lugares.length > 0 && (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-bg">
            {lugares.map((l) => (
              <li key={l.placeId}>
                <button type="button" onClick={() => { onEscolher(l); setQ(''); }} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-zinc-800">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm text-zinc-100">{l.nome}</span>
                    <span className="block text-xs text-zinc-400">{l.endereco}</span>
                  </span>
                </button>
              </li>
            ))}
            {!exemplo && <li translate="no" className="px-3 py-1.5 text-right text-xs text-zinc-400">Google Maps</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
