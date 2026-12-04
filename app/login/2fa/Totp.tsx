'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { codigoTotpValido } from '@/lib/mfa';

const NOME_FATOR = 'Painel Plaquinhas';

function mensagem(e: { message?: string } | null | undefined) {
  const m = e?.message ?? '';
  if (/invalid|expired|incorrect/i.test(m)) return 'Código inválido ou expirado. Confira o relógio do celular e tente de novo.';
  if (/rate|too many/i.test(m)) return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  return m || 'Não foi possível confirmar o código.';
}

function CampoCodigo({
  onConfirmar,
  rotulo = 'Confirmar',
}: {
  onConfirmar: (codigo: string) => Promise<string | null>;
  rotulo?: string;
}) {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const valido = codigoTotpValido(codigo);
    if (!valido) {
      setErro('Digite os 6 números do aplicativo autenticador.');
      return;
    }
    setErro(null);
    setCarregando(true);
    const falha = await onConfirmar(valido);
    if (falha) {
      setErro(falha);
      setCarregando(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div>
        <label className="label" htmlFor="codigo">Código de 6 números</label>
        <input
          id="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          required
          autoFocus
          className="input tracking-[0.3em]"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
        />
      </div>
      {erro && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {erro}
        </p>
      )}
      <button type="submit" disabled={carregando} className="btn-accent h-10 w-full">
        {carregando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {rotulo}
      </button>
    </form>
  );
}

/** Sessão com senha (aal1) e fator já cadastrado: pede o código para subir a aal2. */
export function VerificarTotp({ fatorId, destino }: { fatorId: string; destino: string }) {
  const router = useRouter();
  return (
    <CampoCodigo
      onConfirmar={async (code) => {
        const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: fatorId, code });
        if (error) return mensagem(error);
        router.replace(destino);
        router.refresh();
        return null;
      }}
    />
  );
}

/** Sessão com senha (aal1) e sem fator: cadastra o TOTP com QR Code e já confirma. */
export function CadastrarTotp({ destino }: { destino: string }) {
  const router = useRouter();
  const [fator, setFator] = useState<{ id: string; qr: string; segredo: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function gerar() {
    setErro(null);
    setCarregando(true);
    const auth = createClient().auth;
    // Remove cadastros iniciados e não confirmados (senão o nome do fator fica repetido).
    const { data: lista } = await auth.mfa.listFactors();
    for (const f of lista?.all ?? []) {
      if (f.factor_type === 'totp' && f.status === 'unverified') await auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await auth.mfa.enroll({ factorType: 'totp', friendlyName: NOME_FATOR });
    setCarregando(false);
    if (error || !data) {
      setErro(error?.message ?? 'Não foi possível gerar o QR Code.');
      return;
    }
    setFator({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
  }

  if (!fator) {
    return (
      <div className="mt-6 space-y-4">
        {erro && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {erro}
          </p>
        )}
        <button type="button" onClick={gerar} disabled={carregando} className="btn-accent h-10 w-full">
          {carregando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Gerar QR Code
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>Abra o Google Authenticator, Microsoft Authenticator ou outro app autenticador.</li>
        <li>Leia o QR Code abaixo (ou digite a chave).</li>
        <li>Digite o código de 6 números que aparecer no app.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR em data: URL gerado pelo Supabase */}
      <img src={fator.qr} alt="QR Code para o aplicativo autenticador" className="mx-auto mt-4 h-48 w-48 rounded-lg bg-white p-2" />
      <p className="mt-3 break-all text-center text-xs text-muted">
        Chave: <code className="text-zinc-300">{fator.segredo}</code>
      </p>
      <CampoCodigo
        rotulo="Ativar e entrar"
        onConfirmar={async (code) => {
          const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: fator.id, code });
          if (error) return mensagem(error);
          router.replace(destino);
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}
