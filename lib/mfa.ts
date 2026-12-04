/**
 * Regras do segundo fator (2FA / TOTP) do painel.
 * Funções puras: usadas pelo middleware, por lib/auth.ts e pelos testes.
 *
 * O painel só libera o administrador com sessão `aal2` (senha + código do app
 * autenticador). O banco exige o mesmo em public.is_admin() (migration 004).
 */

export const ROTA_2FA = '/login/2fa';

export type EstadoMfa = { tipo: 'ok' } | { tipo: 'verificar'; fatorId: string } | { tipo: 'cadastrar' };

/**
 * Decide o que falta para a sessão chegar a `aal2`.
 * - `aal2`: liberado.
 * - `aal1` com fator TOTP verificado: pedir o código (challenge + verify).
 * - `aal1` sem fator: cadastrar o TOTP (QR Code) antes de qualquer acesso.
 */
export function decidirMfa(
  nivelAtual: string | null | undefined,
  fatoresTotpVerificados: ReadonlyArray<{ id: string; status?: string }>,
): EstadoMfa {
  if (nivelAtual === 'aal2') return { tipo: 'ok' };
  const fator = fatoresTotpVerificados.find((f) => !f.status || f.status === 'verified');
  if (fator) return { tipo: 'verificar', fatorId: fator.id };
  return { tipo: 'cadastrar' };
}

/** Código TOTP: exatamente 6 dígitos (espaços são ignorados). */
export function codigoTotpValido(codigo: string): string | null {
  const limpo = codigo.replace(/\s+/g, '');
  return /^\d{6}$/.test(limpo) ? limpo : null;
}

export type DecisaoMiddleware = { redirecionar: string } | null;

/**
 * Para onde o middleware manda a pessoa, conforme login e nível da sessão.
 * `destino` já deve ter passado por destinoSeguro().
 * Devolve null quando a requisição segue normalmente.
 */
export function decidirRotaMiddleware(p: {
  path: string;
  logado: boolean;
  aal: string | null | undefined;
  destino: string;
}): DecisaoMiddleware {
  const isPainel = p.path === '/painel' || p.path.startsWith('/painel/');
  const aal2 = p.aal === 'aal2';
  const com2fa = (destino: string) =>
    destino && destino !== '/painel' ? `${ROTA_2FA}?next=${encodeURIComponent(destino)}` : ROTA_2FA;

  if (isPainel) {
    if (!p.logado) return { redirecionar: '/login' };
    if (!aal2) return { redirecionar: com2fa(p.destino) };
    return null;
  }
  if (p.path === '/login') {
    if (!p.logado) return null;
    return { redirecionar: aal2 ? p.destino : com2fa(p.destino) };
  }
  if (p.path === ROTA_2FA) {
    if (!p.logado) return { redirecionar: '/login' };
    if (aal2) return { redirecionar: p.destino };
    return null;
  }
  return null;
}
