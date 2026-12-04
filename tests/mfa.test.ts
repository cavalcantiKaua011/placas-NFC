import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codigoTotpValido, decidirMfa, decidirRotaMiddleware, ROTA_2FA } from '@/lib/mfa';

// ---------------------------------------------------------------------------
// Supabase falso: só o que lib/auth.ts usa.
// ---------------------------------------------------------------------------
const estado = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  aal: 'aal1' as string | null,
  fatoresTotp: [] as { id: string; status: string }[],
  isAdmin: true,
  rpcChamado: 0,
}));

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error('REDIRECT:' + url);
  },
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: estado.user }, error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: estado.aal, nextLevel: 'aal2' }, error: null }),
        listFactors: async () => ({ data: { all: estado.fatoresTotp, totp: estado.fatoresTotp }, error: null }),
      },
    },
    rpc: async () => {
      estado.rpcChamado++;
      return { data: estado.isAdmin, error: null };
    },
  }),
}));

describe('decidirMfa', () => {
  it('aal2 → liberado', () => expect(decidirMfa('aal2', [])).toEqual({ tipo: 'ok' }));
  it('aal1 com fator verificado → pedir código', () =>
    expect(decidirMfa('aal1', [{ id: 'f1', status: 'verified' }])).toEqual({ tipo: 'verificar', fatorId: 'f1' }));
  it('aal1 sem fator → cadastrar', () => expect(decidirMfa('aal1', [])).toEqual({ tipo: 'cadastrar' }));
  it('fator não confirmado não conta', () =>
    expect(decidirMfa('aal1', [{ id: 'f1', status: 'unverified' }])).toEqual({ tipo: 'cadastrar' }));
  it('nível desconhecido ou ausente é tratado como aal1', () => {
    expect(decidirMfa(null, [])).toEqual({ tipo: 'cadastrar' });
    expect(decidirMfa(undefined, [{ id: 'f2' }])).toEqual({ tipo: 'verificar', fatorId: 'f2' });
  });
});

describe('codigoTotpValido', () => {
  it('aceita 6 dígitos, com espaço no meio', () => {
    expect(codigoTotpValido('123456')).toBe('123456');
    expect(codigoTotpValido('123 456')).toBe('123456');
  });
  it('recusa o resto', () => {
    for (const c of ['', '12345', '1234567', 'abcdef', '12345a']) expect(codigoTotpValido(c)).toBeNull();
  });
});

describe('decidirRotaMiddleware', () => {
  const base = { destino: '/painel' };
  it('painel sem login → /login', () =>
    expect(decidirRotaMiddleware({ ...base, path: '/painel', logado: false, aal: null })).toEqual({ redirecionar: '/login' }));
  it('painel com senha só (aal1) → tela do 2FA, guardando o destino', () => {
    expect(decidirRotaMiddleware({ ...base, path: '/painel', logado: true, aal: 'aal1' })).toEqual({ redirecionar: ROTA_2FA });
    expect(decidirRotaMiddleware({ path: '/painel/lotes', logado: true, aal: 'aal1', destino: '/painel/lotes' })).toEqual({
      redirecionar: ROTA_2FA + '?next=' + encodeURIComponent('/painel/lotes'),
    });
  });
  it('painel com aal2 → segue', () =>
    expect(decidirRotaMiddleware({ ...base, path: '/painel', logado: true, aal: 'aal2' })).toBeNull());
  it('/login logado com aal1 → 2FA; com aal2 → destino', () => {
    expect(decidirRotaMiddleware({ ...base, path: '/login', logado: true, aal: 'aal1' })).toEqual({ redirecionar: ROTA_2FA });
    expect(decidirRotaMiddleware({ ...base, path: '/login', logado: true, aal: 'aal2' })).toEqual({ redirecionar: '/painel' });
    expect(decidirRotaMiddleware({ ...base, path: '/login', logado: false, aal: null })).toBeNull();
  });
  it('/login/2fa: sem login → /login; aal1 → fica; aal2 → destino', () => {
    expect(decidirRotaMiddleware({ ...base, path: ROTA_2FA, logado: false, aal: null })).toEqual({ redirecionar: '/login' });
    expect(decidirRotaMiddleware({ ...base, path: ROTA_2FA, logado: true, aal: 'aal1' })).toBeNull();
    expect(decidirRotaMiddleware({ ...base, path: ROTA_2FA, logado: true, aal: 'aal2' })).toEqual({ redirecionar: '/painel' });
  });
});

describe('obterSessao / paginaAdmin / acaoAdmin exigem aal2', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'false');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemplo-ficticio.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'chave-anon-ficticia');
    Object.assign(estado, { user: { id: 'u1', email: 'admin@teste.local' }, aal: 'aal1', fatoresTotp: [], isAdmin: true, rpcChamado: 0 });
  });
  afterEach(() => vi.unstubAllEnvs());

  const auth = () => import('@/lib/auth');

  it('sem login → anônimo', async () => {
    estado.user = null;
    expect((await (await auth()).obterSessao()).estado).toBe('anonimo');
  });

  it('senha certa (aal1) e fator cadastrado → mfa-verificar, sem consultar is_admin', async () => {
    estado.fatoresTotp = [{ id: 'fator-1', status: 'verified' }];
    const s = await (await auth()).obterSessao();
    expect(s).toMatchObject({ estado: 'mfa-verificar', fatorId: 'fator-1', email: 'admin@teste.local' });
    expect(estado.rpcChamado).toBe(0);
  });

  it('senha certa (aal1) sem fator → mfa-cadastrar', async () => {
    expect((await (await auth()).obterSessao()).estado).toBe('mfa-cadastrar');
  });

  it('aal2 e cadastrado em admins → admin', async () => {
    estado.aal = 'aal2';
    expect((await (await auth()).obterSessao()).estado).toBe('admin');
    expect(estado.rpcChamado).toBe(1);
  });

  it('aal2 mas fora de admins → proibido', async () => {
    estado.aal = 'aal2';
    estado.isAdmin = false;
    expect((await (await auth()).obterSessao()).estado).toBe('proibido');
  });

  it('paginaAdmin manda o aal1 para a tela do 2FA', async () => {
    estado.fatoresTotp = [{ id: 'fator-1', status: 'verified' }];
    await expect((await auth()).paginaAdmin()).rejects.toThrow('REDIRECT:' + ROTA_2FA);
  });

  it('Server Actions (acaoAdmin) recusam sessão aal1, com ou sem fator', async () => {
    const { acaoAdmin, NaoAutorizado } = await auth();
    await expect(acaoAdmin()).rejects.toBeInstanceOf(NaoAutorizado);
    estado.fatoresTotp = [{ id: 'fator-1', status: 'verified' }];
    await expect(acaoAdmin()).rejects.toBeInstanceOf(NaoAutorizado);
    estado.aal = 'aal2';
    await expect(acaoAdmin()).resolves.toMatchObject({ estado: 'admin' });
  });
});
