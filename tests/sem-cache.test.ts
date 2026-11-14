import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Regressão do defeito de 13/11/2026: o Next guardava a resposta de resolver_redirect no cache de
// dados e a plaquinha ativada continuava "aguardando" em alguns aparelhos.
describe('consultas ao Supabase nunca usam o cache de dados do Next', () => {
  const chamadas: RequestInit[] = [];
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemplo.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'chave-publica-de-teste';
    chamadas.length = 0;
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      chamadas.push(init);
      return new Response(JSON.stringify([{ status: 'ativa', destino_url: 'https://destino.exemplo.com.br' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it('o cliente da rota pública pede cache: no-store em toda chamada', async () => {
    const { createAnonClient } = await import('@/lib/supabase/server');
    const { data } = await createAnonClient().rpc('resolver_redirect', { p_codigo: 'K7M2QX9P', p_ip_hash: null, p_dispositivo: 'ios' });
    expect(data).toEqual([{ status: 'ativa', destino_url: 'https://destino.exemplo.com.br' }]);
    expect(chamadas.length).toBeGreaterThan(0);
    expect(chamadas.every((c) => c.cache === 'no-store')).toBe(true);
  });

  it('a rota /r e o painel declaram fetchCache = force-no-store', async () => {
    expect((await import('@/app/r/[codigo]/route')).fetchCache).toBe('force-no-store');
    const fs = await import('node:fs');
    expect(fs.readFileSync('app/painel/layout.tsx', 'utf8')).toMatch(/export const fetchCache = 'force-no-store'/);
  });
});
