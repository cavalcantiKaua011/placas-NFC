'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { CheckCircle2, ClipboardPaste, Globe, Instagram, Link2, MessageCircle, Star, UtensilsCrossed, AlertCircle, X } from 'lucide-react';
import { salvarDestino } from '@/app/painel/actions';
import { DESTINOS, DESTINO_TIPOS, mensagemDoWhatsapp, previaDestino } from '@/lib/destino';
import { ehLinkCurtoMaps, linkCompartilhado, nomeNoLink } from '@/lib/google-link';
import { BuscaGoogle } from './BuscaGoogle';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { FormMessage } from '@/components/ui/FormMessage';
import type { ActionState, DestinoTipo, Lugar } from '@/lib/types';

const ICONES: Record<DestinoTipo, React.ComponentType<{ className?: string }>> = {
  google_reviews: Star,
  instagram: Instagram,
  whatsapp: MessageCircle,
  cardapio: UtensilsCrossed,
  site: Globe,
  personalizado: Link2,
};

/** Campos de destino reutilizados no detalhe da plaquinha e no fluxo "Configurar". */
export function CamposDestino({
  tipoInicial,
  valorInicial,
  urlInicial,
  linkInicial = '',
  exigirEscolha = false,
  onEditando,
}: {
  tipoInicial: DestinoTipo | null;
  valorInicial: string | null;
  urlInicial: string | null;
  linkInicial?: string;
  /** Troca de cliente: obriga a escolher entre manter e trocar o destino. */
  exigirEscolha?: boolean;
  onEditando?: (editando: boolean) => void;
}) {
  const [tipo, setTipo] = useState<DestinoTipo>(linkInicial && !urlInicial ? 'google_reviews' : tipoInicial ?? 'google_reviews');
  const [valor, setValor] = useState(urlInicial ? valorInicial ?? '' : linkInicial || (tipoInicial ? valorInicial ?? '' : ''));
  const [mensagem, setMensagem] = useState(tipoInicial === 'whatsapp' ? mensagemDoWhatsapp(urlInicial) : '');
  const [lugar, setLugar] = useState<Lugar | null>(null);
  const meta = DESTINOS[tipo];
  const [resolvendo, setResolvendo] = useState(false);
  const [erroLink, setErroLink] = useState('');
  const [erroColar, setErroColar] = useState('');
  const pedidoColar = useRef(0); // descarta colagem que chega depois de outra ação
  const campo = useRef<HTMLInputElement>(null);
  // Placa configurada abre travada: o destino só muda depois de "Trocar destino".
  const [acao, setAcao] = useState<'' | 'manter' | 'trocar'>('');
  const editando = !urlInicial || acao === 'trocar';
  const googleNovo = editando && tipo === 'google_reviews';
  const inalterado = Boolean(urlInicial) && tipo === 'google_reviews' && tipo === tipoInicial && valor === valorInicial;

  useEffect(() => onEditando?.(editando), [editando, onEditando]);

  function cancelarColar() {
    pedidoColar.current++;
    setErroColar('');
  }

  function escolher(a: '' | 'manter' | 'trocar') {
    cancelarColar();
    setAcao(a);
    if (a === 'trocar') {
      if (linkInicial) {
        setTipo('google_reviews');
        setValor(linkInicial);
        setLugar(null);
      }
      return;
    }
    setTipo(tipoInicial ?? 'google_reviews');
    setValor(valorInicial ?? '');
    setMensagem(tipoInicial === 'whatsapp' ? mensagemDoWhatsapp(urlInicial) : '');
    setLugar(null);
  }

  // Limpar e Colar só mexem no campo da tela; a placa muda apenas ao salvar.
  function limpar() {
    cancelarColar();
    setValor('');
    setLugar(null);
    campo.current?.focus();
  }

  async function colar() {
    cancelarColar();
    const n = pedidoColar.current;
    try {
      const texto = (await navigator.clipboard.readText()).trim().replace(/[\r\n]+/g, ' ');
      if (n !== pedidoColar.current) return;
      if (!texto) return setErroColar('A área de transferência está vazia. Copie o link e tente de novo.');
      const link = (googleNovo && linkCompartilhado(texto)) || texto;
      if (link.length > 2048) return setErroColar('O texto copiado é longo demais. Copie só o link.');
      setValor(link);
      setLugar(null);
    } catch {
      if (n !== pedidoColar.current) return;
      setErroColar('O celular não liberou a colagem. Toque em Colar de novo e confirme no aviso que aparecer. Se não der, toque em Limpar, segure o campo e escolha Colar.');
      // Texto antigo selecionado: a colagem manual substitui tudo.
      campo.current?.select();
    }
  }

  // Impede salvar antes de o link curto ser identificado.
  useEffect(() => {
    campo.current?.setCustomValidity(resolvendo ? 'Aguarde: identificando o comércio.' : '');
  }, [resolvendo]);

  // Link curto do celular (maps.app.goo.gl): o servidor descobre o comércio.
  useEffect(() => {
    setResolvendo(false);
    setErroLink('');
    if (!googleNovo || inalterado || !ehLinkCurtoMaps(valor)) return;
    const ctrl = new AbortController();
    setResolvendo(true);
    fetch(`/painel/google-link?link=${encodeURIComponent(valor.trim())}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        if (ctrl.signal.aborted) return;
        if (d.placeId) {
          setValor(d.placeId);
          setLugar(d.nome ? { placeId: d.placeId, nome: d.nome, endereco: '' } : null);
        }
        else setErroLink(d.error ?? '');
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setErroLink('Não foi possível consultar. Recarregue a página e tente de novo.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setResolvendo(false);
      });
    return () => ctrl.abort();
  }, [valor, googleNovo, inalterado]);

  const previa = inalterado ? { url: urlInicial, erro: null } : valor.trim() ? previaDestino(tipo, valor, mensagem) : null;
  const nome = googleNovo ? lugar?.nome ?? nomeNoLink(valor) : null;

  return (
    <div className="space-y-4">
      <input type="hidden" name="destino_visto" value={urlInicial ?? ''} />
      {urlInicial && (
        <div className="rounded-lg border border-line bg-bg px-3 py-2.5 text-sm">
          <p className="text-xs text-zinc-400">Destino atual{tipoInicial ? ` (${DESTINOS[tipoInicial].label})` : ''}</p>
          <p className="break-all font-mono text-xs text-zinc-200">{urlInicial}</p>
          {linkInicial && acao !== 'trocar' && (
            <p role="alert" className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-sm text-amber-200">
              A loja recebida do Google Maps ainda <strong>não</strong> será usada. Toque em “Trocar destino” para usá-la.
            </p>
          )}
          {exigirEscolha ? (
            <fieldset className="mt-3 space-y-2">
              <legend className="mb-2 text-amber-200">O cliente vai mudar. E o destino?</legend>
              {(['manter', 'trocar'] as const).map((a) => (
                <label key={a} className="flex items-center gap-2">
                  <input type="radio" name="destino_acao" value={a} required checked={acao === a} onChange={() => escolher(a)} />
                  {a === 'manter' ? 'Manter o destino atual' : 'Trocar destino'}
                </label>
              ))}
            </fieldset>
          ) : (
            <>
              <input type="hidden" name="destino_acao" value={acao === 'trocar' ? 'trocar' : 'manter'} />
              <button type="button" className="btn-secondary mt-2" onClick={() => escolher(acao === 'trocar' ? '' : 'trocar')}>
                {acao === 'trocar' ? 'Cancelar troca' : 'Trocar destino'}
              </button>
            </>
          )}
        </div>
      )}
      {editando && (<>
      <input type="hidden" name="destino_tipo" value={tipo} />
      <fieldset>
        <legend className="label">Tipo de destino</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {DESTINO_TIPOS.map((t) => {
            const Icon = ICONES[t];
            const sel = t === tipo;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={sel}
                onClick={() => {
                  if (t === tipo) return;
                  setTipo(t);
                  cancelarColar();
                  setLugar(null);
                  setValor(t === 'google_reviews' && linkInicial ? linkInicial : t === tipoInicial ? valorInicial ?? '' : '');
                }}
                className={`flex flex-col items-center gap-1.5 rounded-lg border px-1 py-3 text-xs transition ${
                  sel ? 'border-accent/60 bg-accent-soft text-zinc-50' : 'border-line bg-bg text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                <Icon className={`h-4 w-4 ${sel ? 'text-accent' : ''}`} aria-hidden />
                {DESTINOS[t].label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {googleNovo && (
        <BuscaGoogle
          onEscolher={(l) => {
            cancelarColar();
            setLugar(l);
            setValor(l.placeId);
          }}
        />
      )}
      {nome && (
        <p className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-sm text-zinc-50">
          {nome}
          <span className="block text-xs text-zinc-400">{lugar?.endereco || 'Confira em "Testar link" antes de salvar.'}</span>
        </p>
      )}

      <div>
        <label className="label" htmlFor="destino_valor">{googleNovo ? 'Link do comércio' : meta.label}</label>
        <input
          ref={campo}
          id="destino_valor"
          name="destino_valor"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value);
            setLugar(null);
            cancelarColar();
          }}
          className="input"
          placeholder={googleNovo ? 'Cole aqui o link do comércio no Google Maps' : meta.placeholder}
          inputMode={tipo === 'whatsapp' ? 'tel' : 'url'}
          autoComplete="off"
          required
          aria-describedby="destino-ajuda destino-previa"
        />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary h-11" onClick={limpar} disabled={!valor}>
            <X className="h-4 w-4" aria-hidden /> Limpar
          </button>
          <button type="button" className="btn-secondary h-11" onClick={colar}>
            <ClipboardPaste className="h-4 w-4" aria-hidden /> Colar
          </button>
        </div>
        <p role="status" className="text-xs text-amber-300">{erroColar}</p>
        <p id="destino-ajuda" className="hint">{googleNovo ? 'O link do Maps vira sozinho o link das estrelas. Também aceita o link "Pedir avaliações" e o Place ID.' : meta.help}</p>
      </div>

      {tipo === 'whatsapp' && (
        <div>
          <label className="label" htmlFor="mensagem">
            Mensagem inicial <span className="font-normal text-zinc-500">(opcional)</span>
          </label>
          <input id="mensagem" name="mensagem" value={mensagem} onChange={(e) => setMensagem(e.target.value)} className="input" placeholder="Olá! Vim pela plaquinha." maxLength={500} />
        </div>
      )}

      <div id="destino-previa" aria-live="polite">
        {previa?.url && (
          <p className="flex items-start gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-xs">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
            <span className="min-w-0">
              <span className="text-zinc-500">Vai redirecionar para </span>
              <span className="break-all font-mono text-zinc-200">{previa.url}</span>
              <a href={previa.url} target="_blank" rel="noopener noreferrer" className="mt-1 block font-medium text-accent underline">
                Testar link
              </a>
            </span>
          </p>
        )}
        {resolvendo && <p className="text-xs text-zinc-400">Identificando o comércio…</p>}
        {previa?.erro && !resolvendo && (
          <p className="flex items-start gap-2 text-xs text-amber-300">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {erroLink || previa.erro}
          </p>
        )}
      </div>
      </>)}
    </div>
  );
}

export function DestinoForm({
  id,
  tipo,
  valor,
  url,
}: {
  id: string;
  tipo: DestinoTipo | null;
  valor: string | null;
  url: string | null;
}) {
  const [state, action] = useFormState<ActionState, FormData>(salvarDestino, {});
  const [editando, setEditando] = useState(!url);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <CamposDestino tipoInicial={tipo} valorInicial={valor} urlInicial={url} onEditando={setEditando} />
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <FormMessage state={state} />
        {editando && <SubmitButton className="btn-accent sm:ml-auto">Salvar destino</SubmitButton>}
      </div>
    </form>
  );
}
