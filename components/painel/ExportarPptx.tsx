'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, XCircle } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import type { Conferencia } from '@/lib/pptx/verificar';
import type { Distribuicao } from '@/lib/pptx/plano';

type Pedido = { loteId: string } | { ids: string[]; distribuicao: Distribuicao[] };

function Item({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-label="OK" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-label="Falhou" />}
      <span>{children}</span>
    </li>
  );
}

/** Resultado da conferência feita no arquivo já gerado (não no plano). */
export function PainelConferencia({ c, nome }: { c: Conferencia; nome: string }) {
  return (
    <div className="space-y-3 rounded-lg border border-line bg-bg p-4 text-sm" role="status">
      <p className="break-all font-mono text-xs text-zinc-400">{nome}</p>
      <ul className="space-y-1.5 text-zinc-200">
        <Item ok={c.geradas === c.solicitadas}>
          {formatNumber(c.solicitadas)} solicitadas · {formatNumber(c.geradas)} geradas
        </Item>
        <Item ok={c.identificadoresUnicos === c.solicitadas}>{formatNumber(c.identificadoresUnicos)} identificadores únicos</Item>
        <Item ok={c.qrCodesUnicos === c.solicitadas && c.urlsUnicas === c.solicitadas}>{formatNumber(c.qrCodesUnicos)} QR Codes únicos</Item>
        <Item ok={c.porModelo.every((m) => m.geradas === m.solicitadas)}>
          Por modelo: {c.porModelo.map((m) => `${m.nome} ${m.geradas}`).join(' · ')}
        </Item>
        <Item ok={c.duplicidades.length === 0}>{c.duplicidades.length === 0 ? 'Nenhuma duplicidade' : `${c.duplicidades.length} duplicidade(s)`}</Item>
        <Item ok>{formatNumber(c.paginas)} páginas</Item>
        <Item ok={c.formatoConfere}>
          Arte de {c.cartaoCm} × {c.cartaoCm} cm, QR de {c.qrCm} × {c.qrCm} cm
          {!c.formatoConfere && ` (o padrão de impressão é ${c.formatoAlvoCm} × ${c.formatoAlvoCm} cm)`}
        </Item>
      </ul>
      {c.aprovado ? (
        <p className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2.5 font-medium text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Aprovado para impressão.
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <strong>Não enviar para a gráfica.</strong> Quantidades e QR Codes estão corretos, mas o arquivo usa o modelo de arte
            anterior ({c.cartaoCm} × {c.cartaoCm} cm). Serve para conferência. O arquivo aprovado sai quando o modelo de{' '}
            {c.formatoAlvoCm} × {c.formatoAlvoCm} cm for integrado.
          </span>
        </p>
      )}
    </div>
  );
}

export function ExportarPptx({ pedido, podeGerar = true, rotulo = 'Gerar PowerPoint' }: { pedido: Pedido; podeGerar?: boolean; rotulo?: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<'pronto' | 'gerando' | 'ok' | 'erro'>('pronto');
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState<{ c: Conferencia; nome: string } | null>(null);

  async function gerar() {
    setEstado('gerando');
    setErro('');
    setResultado(null);
    try {
      const res = await fetch('/painel/plaquinhas/pptx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pedido),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error ?? `Falha ao gerar (erro ${res.status}).`);
      }
      const blob = await res.blob();
      const nome = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'plaquinhas.pptx';
      const c = JSON.parse(decodeURIComponent(res.headers.get('X-Conferencia') ?? '')) as Conferencia;
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = nome;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 5000);
      setResultado({ c, nome });
      setEstado('ok');
      router.refresh(); // atualiza o histórico de exportações
    } catch (e) {
      setEstado('erro');
      setErro(e instanceof Error ? e.message : 'Falha ao gerar o PowerPoint.');
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" className="btn-accent" onClick={gerar} disabled={!podeGerar || estado === 'gerando'}>
        {estado === 'gerando' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
        {estado === 'gerando' ? 'Gerando e conferindo…' : rotulo}
      </button>
      {estado === 'erro' && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {erro}
        </p>
      )}
      {resultado && <PainelConferencia c={resultado.c} nome={resultado.nome} />}
    </div>
  );
}
