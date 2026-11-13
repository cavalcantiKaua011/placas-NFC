'use client';

import { useState } from 'react';
import { Ban, Nfc, PackageCheck, Send } from 'lucide-react';
import { alterarStatusLote, registrarNfcLote } from '@/app/painel/actions';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import type { ActionState, LoteStatus } from '@/lib/types';

export function AcoesLote({
  id,
  codigo,
  status,
  exportado,
  nfcPendentes,
}: {
  id: string;
  codigo: string;
  status: LoteStatus;
  exportado: boolean;
  nfcPendentes: number;
}) {
  const [msg, setMsg] = useState<ActionState>({});
  if (status === 'cancelado') return <p className="text-sm text-muted">Lote cancelado. Os códigos continuam reservados e não serão emitidos de novo.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {exportado && (status === 'exportado' || status === 'gerado') && (
          <ConfirmButton
            title={`Marcar ${codigo} como enviado à gráfica?`}
            description="Use depois de mandar o arquivo. Serve para saber quais códigos já estão em produção."
            confirmLabel="Marcar como enviado"
            action={() => alterarStatusLote(id, 'enviado')}
            onDone={setMsg}
          >
            <Send className="h-4 w-4" aria-hidden /> Enviado à gráfica
          </ConfirmButton>
        )}
        {status === 'enviado' && (
          <ConfirmButton
            title={`Marcar ${codigo} como recebido?`}
            description="Use quando as placas chegarem e a quantidade por arte tiver sido conferida."
            confirmLabel="Marcar como recebido"
            action={() => alterarStatusLote(id, 'recebido')}
            onDone={setMsg}
          >
            <PackageCheck className="h-4 w-4" aria-hidden /> Recebido
          </ConfirmButton>
        )}
        {nfcPendentes > 0 && (
          <ConfirmButton
            title={`Registrar NFC gravado pelo fornecedor em ${nfcPendentes} unidade(s)?`}
            description={
              <>
                Use <strong className="text-zinc-200">somente</strong> se as placas chegaram com o chip já gravado e você testou uma
                amostra aproximando o celular. Fica registrado como “gravado pelo fornecedor, confirmação manual”.
              </>
            }
            confirmLabel="Registrar"
            action={() => registrarNfcLote(id)}
            onDone={setMsg}
          >
            <Nfc className="h-4 w-4" aria-hidden /> NFC veio gravado
          </ConfirmButton>
        )}
        {(status === 'gerado' || status === 'exportado') && (
          <ConfirmButton
            className="btn-danger"
            danger
            title={`Cancelar o lote ${codigo}?`}
            description="As plaquinhas do lote não são apagadas e os códigos nunca voltam a ser emitidos. Use se o lote não vai para a gráfica."
            confirmLabel="Cancelar lote"
            action={() => alterarStatusLote(id, 'cancelado')}
            onDone={setMsg}
          >
            <Ban className="h-4 w-4" aria-hidden /> Cancelar lote
          </ConfirmButton>
        )}
      </div>
      {msg.ok && msg.message && <p role="status" className="text-sm text-emerald-300">{msg.message}</p>}
    </div>
  );
}
