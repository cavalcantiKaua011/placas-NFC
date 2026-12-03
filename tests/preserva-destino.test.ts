import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = { obterPlaquinha: vi.fn(), salvarDestino: vi.fn(), alterarStatus: vi.fn(), configurar: vi.fn(), obterCliente: vi.fn() };
vi.mock('@/lib/auth', () => ({ acaoAdmin: async () => ({ repo, demo: false }), NaoAutorizado: class extends Error {} }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({ headers: () => new Headers({ host: 'localhost:3000' }) }));
import { configurarPlaquinha, salvarDestino } from '@/app/painel/actions';

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};
const ANTIGOS = ['https://maps.app.goo.gl/antigo', 'https://maps.google.com/?cid=123', 'https://share.google/abc', 'https://g.page/r/X/review'];
const placa = (url: string) => ({ id: 'p1', codigo_publico: 'AAAA2222', status: 'ativa', cliente_id: 'c1', nome_empresa: 'X', destino_tipo: 'google_reviews', destino_valor: url, destino_url: url });
beforeEach(() => Object.values(repo).forEach((f) => f.mockReset()));

describe('placa que já funciona', () => {
  it.each(ANTIGOS)('salvar sem mexer mantém %s', async (url) => {
    repo.obterPlaquinha.mockResolvedValue(placa(url));
    repo.obterCliente.mockResolvedValue({ id: 'c1', nome_empresa: 'X' });
    const campos = { destino_tipo: 'google_reviews', destino_valor: url };
    const a = await salvarDestino({}, fd({ id: 'p1', ...campos }));
    expect(a.error).toBeUndefined();
    expect(repo.salvarDestino).toHaveBeenCalledWith('p1', { tipo: 'google_reviews', valor: url, url });
    const b = await configurarPlaquinha({}, fd({ plaque_id: 'p1', cliente_modo: 'existente', cliente_id: 'c1', ...campos }));
    expect(b.error).toBeUndefined();
    expect(repo.configurar.mock.calls[0][1].destino.url).toBe(url);
  });
  it('link novo não identificado é recusado sem gravar', async () => {
    repo.obterPlaquinha.mockResolvedValue(placa(ANTIGOS[3]));
    const r = await salvarDestino({}, fd({ id: 'p1', destino_tipo: 'google_reviews', destino_valor: ANTIGOS[1] }));
    expect(r.error).toBeTruthy();
    expect(repo.salvarDestino).not.toHaveBeenCalled();
  });
});
