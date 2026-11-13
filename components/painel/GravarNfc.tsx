'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, Nfc, Smartphone, Undo2 } from 'lucide-react';
import { registrarNfc } from '@/app/painel/actions';
import { detectarRecursos, type Recursos } from '@/lib/dispositivo';
import { formatDateTime } from '@/lib/format';
import { CopyButton } from '@/components/ui/CopyButton';
import type { NfcMetodo } from '@/lib/types';

/* Tipos mínimos da Web NFC (não fazem parte do TypeScript padrão). */
interface NdefRecord {
  recordType: string;
  data?: DataView;
}
interface NdefReadingEvent extends Event {
  message: { records: NdefRecord[] };
}
interface NdefReader extends EventTarget {
  write(msg: { records: { recordType: string; data: string }[] }, opts?: { signal?: AbortSignal; overwrite?: boolean }): Promise<void>;
  scan(opts?: { signal?: AbortSignal }): Promise<void>;
}

const METODO_LABEL: Record<NfcMetodo, string> = {
  web_nfc: 'gravado por este sistema, pelo navegador',
  app_externo: 'gravado por aplicativo (confirmação manual)',
  fornecedor: 'gravado pelo fornecedor (confirmação manual)',
};

function erroNfc(e: unknown): string {
  const nome = (e as { name?: string })?.name;
  if (nome === 'NotAllowedError') return 'Permissão de NFC negada. Toque no cadeado ao lado do endereço → Permissões → NFC → Permitir.';
  if (nome === 'NotSupportedError') return 'Este aparelho não tem NFC ou o chip não é compatível (precisa ser NDEF, ex.: NTAG213/215/216).';
  if (nome === 'NotReadableError') return 'O NFC do aparelho está desligado. Ative em Configurações → Conexões → NFC.';
  if (nome === 'NetworkError') return 'A gravação falhou: o chip saiu de perto antes de terminar, ou está protegido contra gravação. Tente de novo, sem mover o celular.';
  if (nome === 'AbortError') return 'Gravação cancelada.';
  return 'Não foi possível gravar o chip. Tente de novo.';
}

type Fase = 'parado' | 'gravando' | 'conferindo';

/**
 * Gravação do chip NFC com a URL permanente da plaquinha (a mesma do QR Code).
 * - Chrome no Android: grava e confere pelo próprio navegador (Web NFC).
 * - iPhone: o Safari NÃO tem Web NFC. O caminho é gravar com um aplicativo (NFC Tools)
 *   e confirmar aqui. Fica registrado como confirmação manual, não como gravação conferida.
 * Nada é marcado como gravado sem a gravação ter acontecido ou sem confirmação explícita.
 */
export function GravarNfc({
  id,
  url,
  gravadoEm,
  metodo,
  verificado,
  dominioOk,
}: {
  id: string;
  url: string;
  gravadoEm: string | null;
  metodo: NfcMetodo | null;
  verificado: boolean;
  /** false = domínio definitivo não configurado: gravar agora poderia gravar o endereço errado. */
  dominioOk: boolean;
}) {
  const [rec, setRec] = useState<Recursos | null>(null);
  const [fase, setFase] = useState<Fase>('parado');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abaIphone, setAbaIphone] = useState(false);
  const [salvando, salvar] = useTransition();
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => {
    const r = detectarRecursos();
    setRec(r);
    setAbaIphone(r.plataforma === 'ios');
    return () => ctrl.current?.abort();
  }, []);

  const registrar = (m: NfcMetodo | null, conferido = false) =>
    salvar(async () => {
      const r = await registrarNfc(id, m, conferido);
      if (r.error) setErro(r.error);
    });

  async function gravarPeloNavegador() {
    setErro(null);
    setAviso(null);
    const Leitor = (window as unknown as { NDEFReader: new () => NdefReader }).NDEFReader;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    try {
      setFase('gravando');
      const ndef = new Leitor();
      await ndef.write({ records: [{ recordType: 'url', data: url }] }, { signal: c.signal, overwrite: true });

      // Conferência: lê o chip de volta e compara com a URL esperada.
      setFase('conferindo');
      const lido = await new Promise<string | null>((ok) => {
        const limite = setTimeout(() => ok(null), 20_000);
        ndef.addEventListener('reading', (ev) => {
          const reg = (ev as NdefReadingEvent).message.records.find((r) => r.recordType === 'url' || r.recordType === 'absolute-url');
          clearTimeout(limite);
          ok(reg?.data ? new TextDecoder().decode(reg.data) : '');
        });
        ndef.scan({ signal: c.signal }).catch(() => {
          clearTimeout(limite);
          ok(null);
        });
      });
      c.abort();

      if (lido === url) {
        registrar('web_nfc', true);
      } else if (lido === null) {
        setAviso('O chip foi gravado, mas não conseguimos ler de volta para conferir. Ficou registrado como gravado sem conferência: teste aproximando o celular.');
        registrar('web_nfc', false);
      } else {
        setErro(`O chip respondeu com um conteúdo diferente do esperado (${lido || 'vazio'}). Não foi marcado como gravado. Grave de novo.`);
      }
    } catch (e) {
      setErro(erroNfc(e));
    } finally {
      setFase('parado');
    }
  }

  const ocupado = fase !== 'parado' || salvando;

  return (
    <div className="space-y-4 text-sm">
      {/* Estado atual, sempre vindo do banco */}
      {gravadoEm && metodo ? (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="font-medium">NFC gravado{verificado ? ' e conferido por leitura' : ''}</p>
            <p className="text-xs text-emerald-200/80">
              {METODO_LABEL[metodo]} · {formatDateTime(gravadoEm)}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
          <CircleDashed className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">NFC pendente de gravação</p>
            <p className="text-xs text-amber-200/80">O cadastro existe, mas o chip físico ainda não recebeu o link.</p>
          </div>
        </div>
      )}

      <div>
        <p className="text-xs text-muted">Link a gravar no chip (o mesmo do QR Code)</p>
        <div className="mt-1 flex items-center gap-1 rounded-lg border border-line bg-bg py-1 pl-3 pr-1">
          <span className="min-w-0 flex-1 break-all font-mono text-xs text-zinc-200">{url}</span>
          <CopyButton value={url} />
        </div>
      </div>

      {!dominioOk && (
        <p role="alert" className="flex items-start gap-2 text-xs text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          O domínio definitivo (NEXT_PUBLIC_SITE_URL) não está configurado. Não grave chips enquanto este aviso aparecer: o link
          acima pode não ser o endereço definitivo.
        </p>
      )}

      {rec && dominioOk && (
        <>
          <div role="tablist" aria-label="Aparelho usado para gravar" className="grid grid-cols-2 rounded-lg border border-line bg-bg p-0.5 text-xs">
            {[false, true].map((ios) => (
              <button
                key={String(ios)}
                type="button"
                role="tab"
                aria-selected={abaIphone === ios}
                onClick={() => setAbaIphone(ios)}
                className={`rounded-md py-1.5 transition ${abaIphone === ios ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {ios ? 'iPhone' : 'Android'}
              </button>
            ))}
          </div>

          {!abaIphone ? (
            rec.webNfc ? (
              <div className="space-y-2">
                <button type="button" className="btn-accent w-full" onClick={gravarPeloNavegador} disabled={ocupado}>
                  {fase !== 'parado' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Nfc className="h-4 w-4" aria-hidden />}
                  {gravadoEm ? 'Gravar de novo' : 'Gravar chip agora'}
                </button>
                {fase === 'gravando' && <p role="status" className="text-xs text-zinc-300">Encoste a parte de trás do celular na plaquinha e mantenha até vibrar.</p>}
                {fase === 'conferindo' && <p role="status" className="text-xs text-zinc-300">Gravado. Afaste e encoste de novo para conferir a leitura.</p>}
                {fase !== 'parado' && (
                  <button type="button" className="btn-ghost h-8 w-full text-xs" onClick={() => ctrl.current?.abort()}>
                    Cancelar
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-xs text-muted">
                <p className="flex items-start gap-2 text-zinc-300">
                  <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {rec.plataforma === 'android'
                    ? 'Este navegador não grava NFC. Abra o painel no Google Chrome deste celular (com o NFC ligado) para gravar daqui.'
                    : rec.plataforma === 'ios'
                      ? 'Você está em um iPhone: use a aba “iPhone”. Para gravar por aqui, abra o painel no Chrome de um celular Android.'
                      : 'Computadores não gravam NFC pelo navegador. Abra o painel no Chrome de um celular Android para gravar daqui.'}
                </p>
                <p>Sem Chrome? Use o app NFC Tools no Android, do mesmo jeito descrito na aba “iPhone”.</p>
              </div>
            )
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted">
                O Safari do iPhone não grava NFC por páginas da web (limitação da Apple). Grave com um aplicativo e confirme aqui:
              </p>
              <ol className="list-decimal space-y-1.5 pl-5 text-xs text-zinc-300">
                <li>Copie o link acima (botão ao lado dele).</li>
                <li>Abra o app <strong>NFC Tools</strong> (gratuito na App Store).</li>
                <li>Toque em <strong>Gravar</strong> → <strong>Adicionar um registro</strong> → <strong>URL / URI</strong>.</li>
                <li>Cole o link, confirme e toque em <strong>Gravar</strong>.</li>
                <li>Encoste o topo do iPhone na plaquinha até aparecer a confirmação.</li>
                <li>Teste: saia do app e encoste o iPhone de novo. Deve aparecer um aviso com este mesmo link.</li>
              </ol>
              <button type="button" className="btn-secondary w-full" onClick={() => registrar('app_externo')} disabled={ocupado}>
                {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                Gravei pelo aplicativo e testei
              </button>
            </div>
          )}
        </>
      )}

      {aviso && <p role="status" className="text-xs text-amber-300">{aviso}</p>}
      {erro && <p role="alert" className="text-xs text-red-300">{erro}</p>}

      {gravadoEm && (
        <button type="button" className="btn-ghost h-8 px-2 text-xs" onClick={() => registrar(null)} disabled={ocupado}>
          <Undo2 className="h-3.5 w-3.5" aria-hidden /> Marcar como pendente de novo
        </button>
      )}
    </div>
  );
}
