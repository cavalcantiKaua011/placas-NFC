import { expect, it, vi } from 'vitest';
import { SupabaseRepo } from '@/lib/data/supabase-repo';

it('falha ao ler o destino vira erro, para nunca regravar placa às cegas', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const consulta = (r: unknown) => {
    const q: Record<string, unknown> = { maybeSingle: async () => r };
    q.select = q.eq = () => q;
    return q;
  };
  const db = { from: (t: string) => (t === 'vw_plaquinhas' ? consulta({ data: { id: 'p1' }, error: null }) : consulta({ data: null, error: { message: 'timeout' } })) };
  await expect(new SupabaseRepo(db as never).obterPlaquinha('p1')).rejects.toThrow();
});
