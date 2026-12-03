import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarExemplos, buscarNoGoogle, GoogleIndisponivel } from '@/lib/google-lugares';

afterEach(() => vi.unstubAllGlobals());
const resposta = (corpo: unknown, status = 200) => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(corpo), { status }));
  vi.stubGlobal('fetch', f);
  return f;
};
const item = (placeId: string, nome: string, end?: string) => ({
  placePrediction: { placeId, structuredFormat: { mainText: { text: nome }, secondaryText: end ? { text: end } : undefined } },
});

describe('busca no Google', () => {
  it('devolve nome, endereço e Place ID; descarta ID fora do formato', async () => {
    const f = resposta({ suggestions: [item('ChIJabcdefghijk', 'Padaria', 'Santos'), item('EiQxxxxxxxxxxxx', 'Rua'), {}] });
    expect(await buscarNoGoogle('padaria', 'CHAVE')).toEqual([{ placeId: 'ChIJabcdefghijk', nome: 'Padaria', endereco: 'Santos' }]);
    expect(f.mock.calls[0][0]).not.toContain('CHAVE');
  });
  it('sem resultado devolve lista vazia', async () => {
    resposta({});
    expect(await buscarNoGoogle('zzz', 'x')).toEqual([]);
  });
  it('erro do Google vira mensagem amigável, sem a chave', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    resposta({ error: 'x' }, 403);
    const e = await buscarNoGoogle('padaria', 'SEGREDO').catch((x) => x);
    expect(e).toBeInstanceOf(GoogleIndisponivel);
    expect(e.message).not.toContain('SEGREDO');
  });
  it('resposta inválida do Google é erro, não lista vazia', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 200 }));
    await expect(buscarNoGoogle('padaria', 'x')).rejects.toBeInstanceOf(GoogleIndisponivel);
  });
  it('exemplos ignoram acento', () => {
    expect(buscarExemplos('ficticia')).toHaveLength(2);
  });
});
