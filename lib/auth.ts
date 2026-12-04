import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isDemo, supabaseEnv } from '@/lib/env';
import { DEMO_COOKIE } from '@/lib/demo-cookie';
import { createClient } from '@/lib/supabase/server';
import { SupabaseRepo } from '@/lib/data/supabase-repo';
import { DemoRepo } from '@/lib/data/demo-repo';
import type { Repo } from '@/lib/data/repo';
import { decidirMfa, ROTA_2FA } from '@/lib/mfa';

export type Sessao =
  | { estado: 'admin'; email: string; demo: boolean; repo: Repo }
  | { estado: 'anonimo' }
  | { estado: 'proibido'; email: string }
  | { estado: 'mfa-verificar'; email: string; fatorId: string }
  | { estado: 'mfa-cadastrar'; email: string }
  | { estado: 'sem-config' };

/**
 * Identifica o administrador. A autorização vem da tabela public.admins
 * (função is_admin no banco) — estar logado NÃO basta: a sessão também precisa
 * do segundo fator (aal2, código TOTP do app autenticador).
 * `cache` evita repetir a consulta entre layout e página na mesma requisição.
 */
export const obterSessao = cache(async (): Promise<Sessao> => {
  if (isDemo()) {
    const logado = (await cookies()).get(DEMO_COOKIE)?.value === '1';
    return logado ? { estado: 'admin', email: 'demonstracao@exemplo.com', demo: true, repo: new DemoRepo() } : { estado: 'anonimo' };
  }

  if (!supabaseEnv()) return { estado: 'sem-config' };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { estado: 'anonimo' };
  const email = user.email ?? '';

  // 2FA obrigatório: sem aal2 nada do painel é liberado (o banco exige o mesmo em is_admin()).
  const { data: aal, error: erroAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (erroAal) return { estado: 'proibido', email };
  if (aal?.currentLevel !== 'aal2') {
    const { data: fatores, error: erroFatores } = await supabase.auth.mfa.listFactors();
    if (erroFatores) return { estado: 'proibido', email };
    const mfa = decidirMfa(aal?.currentLevel, fatores?.totp ?? []);
    if (mfa.tipo === 'verificar') return { estado: 'mfa-verificar', email, fatorId: mfa.fatorId };
    if (mfa.tipo === 'cadastrar') return { estado: 'mfa-cadastrar', email };
  }

  const { data: admin, error } = await supabase.rpc('is_admin');
  if (error || admin !== true) return { estado: 'proibido', email };

  return { estado: 'admin', email, demo: false, repo: new SupabaseRepo(supabase) };
});

/** Para páginas do painel: garante administrador ou redireciona ao login. */
export async function paginaAdmin() {
  const s = await obterSessao();
  if (s.estado === 'mfa-verificar' || s.estado === 'mfa-cadastrar') redirect(ROTA_2FA);
  if (s.estado !== 'admin') redirect('/login');
  return s;
}

export class NaoAutorizado extends Error {
  constructor() {
    super('Sessão expirada ou sem permissão. Entre novamente.');
  }
}

/** Para Server Actions: lança erro se não for administrador com 2FA (nunca confia no cliente). */
export async function acaoAdmin() {
  const s = await obterSessao();
  if (s.estado !== 'admin') throw new NaoAutorizado();
  return s;
}
