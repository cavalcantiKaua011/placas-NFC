import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = { obterPlaquinha: vi.fn(), salvarDestino: vi.fn(), alterarStatus: vi.fn(), configurar: vi.fn(), obterCliente: vi.fn(), vincularCliente: vi.fn(), criarCliente: vi.fn(), clienteDuplicado: vi.fn() };
vi.mock('@/lib/auth', () => ({ acaoAdmin: async () => ({ repo, demo: false }), NaoAutorizado: class extends Error {} }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({ headers: () => new Headers({ host: 'localhost:3000' }) }));
import { configurarPlaquinha, salvarDestino, vincularCliente } from '@/app/painel/actions';

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};
const MAPS = 'https://maps.google.com/?q=Loja&ftid=0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52';
const ESTRELAS = 'https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4';
const TIPOS: [string, string, string][] = [
  ['google_reviews', 'https://maps.app.goo.gl/antigo', 'https://maps.app.goo.gl/antigo'],
  ['google_reviews', MAPS, MAPS],
  ['whatsapp', '11912345678', 'https://wa.me/5511912345678?text=Oi'],
  ['instagram', '@loja', 'https://instagram.com/loja'],
  ['cardapio', 'https://a.com/x', 'https://a.com/x'],
  ['site', 'a.com', 'https://a.com/'],
  ['personalizado', 'https://b.com/', 'https://b.com/'],
];
const placa = ([tipo, valor, url]: [string, string, string]) => ({ id: 'p1', codigo_publico: 'AAAA2222', status: 'ativa', cliente_id: 'c1', nome_empresa: 'Loja 1', destino_tipo: tipo, destino_valor: valor, destino_url: url });
const semTocarDestino = () => {
  expect(repo.salvarDestino).not.toHaveBeenCalled();
  expect(repo.configurar).not.toHaveBeenCalled();
};
const base = (url: string) => ({ id: 'p1', plaque_id: 'p1', cliente_visto: 'c1', destino_visto: url, cliente_modo: 'existente', cliente_id: 'c1' });
beforeEach(() => {
  Object.values(repo).forEach((f) => f.mockReset());
  repo.obterCliente.mockImplementation(async (id: string) => ({ id, nome_empresa: id }));
});

describe.each(TIPOS)('placa configurada: %s %s', (...d) => {
  const url = d[2];
  beforeEach(() => repo.obterPlaquinha.mockResolvedValue(placa(d)));

  it.each(['', 'manter', 'qualquer'])('sem pedir troca (%s) nunca grava destino, mesmo com outro link no envio', async (acao) => {
    const extra = { destino_tipo: 'site', destino_valor: 'https://invasor.com', destino_acao: acao };
    await salvarDestino({}, fd({ ...base(url), ...extra }));
    const r = await configurarPlaquinha({}, fd({ ...base(url), ...extra }));
    expect(r.resultado?.destino_mantido).toBe(true);
    expect(r.resultado?.destino_url).toBe(url);
    semTocarDestino();
  });
  it('transferir exige escolha; manter só troca o cliente', async () => {
    const t = { ...base(url), cliente_id: 'c2', confirmar_troca: '1' };
    expect((await configurarPlaquinha({}, fd(t))).error).toContain('mantido ou trocado');
    expect(repo.vincularCliente).not.toHaveBeenCalled();
    await configurarPlaquinha({}, fd({ ...t, destino_acao: 'manter' }));
    expect(repo.vincularCliente).toHaveBeenCalledWith('p1', 'c2');
    semTocarDestino();
  });
  it('clicar em trocar sem mudar nada não grava', async () => {
    await salvarDestino({}, fd({ ...base(url), destino_acao: 'trocar', destino_tipo: d[0], destino_valor: d[1], mensagem: 'Oi' }));
    semTocarDestino();
  });
  it('trocar de verdade grava o novo', async () => {
    const r = await salvarDestino({}, fd({ ...base(url), destino_acao: 'trocar', destino_tipo: 'instagram', destino_valor: '@nova' }));
    expect(r.error).toBeUndefined();
    expect(repo.salvarDestino).toHaveBeenCalledWith('p1', { tipo: 'instagram', valor: '@nova', url: 'https://instagram.com/nova' });
  });
  it('tela desatualizada é recusada', async () => {
    const velho = { ...base('https://velho.com/'), destino_acao: 'trocar', destino_tipo: 'instagram', destino_valor: '@nova' };
    expect((await salvarDestino({}, fd(velho))).error).toContain('mudou em outra tela');
    expect((await configurarPlaquinha({}, fd(velho))).error).toContain('mudou em outra tela');
    expect((await vincularCliente({}, fd({ id: 'p1', cliente_visto: 'c9', cliente_id: 'c2', confirmar_troca: '1' }))).error).toContain('mudou em outra tela');
    expect(repo.vincularCliente).not.toHaveBeenCalled();
    semTocarDestino();
  });
});

describe('Google', () => {
  const nova = { ...placa(['', '', '']), cliente_id: null, destino_tipo: null, destino_valor: null, destino_url: null };
  it('placa nova: converte, guarda o Place ID e salvar de novo não muda', async () => {
    repo.obterPlaquinha.mockResolvedValue(nova);
    await salvarDestino({}, fd({ ...base(''), destino_tipo: 'google_reviews', destino_valor: MAPS }));
    const d = repo.salvarDestino.mock.calls[0][1];
    expect(d).toEqual({ tipo: 'google_reviews', valor: 'ChIJN1t_tDeuEmsRUsoyG83frY4', url: ESTRELAS });
    repo.salvarDestino.mockClear();
    repo.obterPlaquinha.mockResolvedValue(placa([d.tipo, d.valor, d.url]));
    for (const v of [d.valor, MAPS]) await salvarDestino({}, fd({ ...base(d.url), destino_acao: 'trocar', destino_tipo: d.tipo, destino_valor: v }));
    semTocarDestino();
  });
  it('transferir trocando destino grava cliente e destino juntos; igual ao atual é recusado', async () => {
    const atual = placa(['instagram', '@loja', 'https://instagram.com/loja']);
    repo.obterPlaquinha.mockResolvedValue(atual);
    const t = { ...base(atual.destino_url), cliente_id: 'c2', confirmar_troca: '1', destino_acao: 'trocar' };
    expect((await configurarPlaquinha({}, fd({ ...t, destino_tipo: 'instagram', destino_valor: '@loja' }))).error).toContain('igual ao atual');
    semTocarDestino();
    await configurarPlaquinha({}, fd({ ...t, destino_tipo: 'google_reviews', destino_valor: MAPS }));
    expect(repo.configurar.mock.calls[0][1]).toMatchObject({ clienteId: 'c2', destino: { url: ESTRELAS } });
  });
  it('novo cliente mantendo destino', async () => {
    repo.obterPlaquinha.mockResolvedValue(placa(TIPOS[3]));
    repo.criarCliente.mockResolvedValue({ id: 'c3' });
    await configurarPlaquinha({}, fd({ ...base(TIPOS[3][2]), cliente_modo: 'novo', novo_nome_empresa: 'Loja 3', confirmar_troca: '1', destino_acao: 'manter' }));
    expect(repo.vincularCliente).toHaveBeenCalledWith('p1', 'c3');
    semTocarDestino();
  });
  it('link não identificado é recusado sem gravar', async () => {
    repo.obterPlaquinha.mockResolvedValue(nova);
    expect((await salvarDestino({}, fd({ ...base(''), destino_tipo: 'google_reviews', destino_valor: 'https://maps.google.com/?cid=1' }))).error).toBeTruthy();
    semTocarDestino();
  });
});
