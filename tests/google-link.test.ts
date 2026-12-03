import { afterEach, describe, expect, it, vi } from 'vitest';
import { ehLinkCurtoMaps, linkCompartilhado, placeIdDoLink, placeIdDoPar } from '@/lib/google-link';
import { resolverLinkCurto } from '@/lib/google-link-curto';
import { destinoSeguro } from '@/lib/destino-login';
import { DestinoInvalido, montarDestinoUrl } from '@/lib/destino';

const A = '0x6b12ae37b47f5b37', B = '0x8eaddfcd1b32ca52', ID = 'ChIJN1t_tDeuEmsRUsoyG83frY4';
const CHEIO = `https://www.google.com/maps/place/Loja/@-23.9,-46.3,17z/data=!3m1!4b1!4m6!3m5!1s${A}:${B}!8m2!3d-33.8!4d151.1!16s%2Fg%2F1x`;
const CIDADE = '!1s0x94ce1:0x94ce2';
afterEach(() => vi.unstubAllGlobals());

describe('link do Google Maps', () => {
  it('par vira o Place ID oficial', () => expect(placeIdDoPar(A, B)).toBe(ID));
  it('link completo e ftid', () => {
    expect(placeIdDoLink(CHEIO)).toBe(ID);
    expect(placeIdDoLink(`https://maps.google.com/?q=Loja&ftid=${A}:${B}`)).toBe(ID);
  });
  it('recusa link com mais de um lugar', () => {
    expect(placeIdDoLink(CHEIO.replace('!4m6', `!4m6${CIDADE}`))).toBeNull();
    expect(placeIdDoLink(`https://www.google.com/maps/place/x/data=${CIDADE}!1s${A}:${B}`)).toBeNull();
  });
  it('aceita sem https, outro país e Place ID no link', () => {
    expect(placeIdDoLink(CHEIO.replace('https://', ''))).toBe(ID);
    expect(placeIdDoLink(CHEIO.replace('google.com', 'google.pt'))).toBe(ID);
    expect(placeIdDoLink(`https://www.google.com/maps/place/?q=place_id:${ID}`)).toBe(ID);
    expect(placeIdDoLink(`https://www.google.com/maps/search/?api=1&query=x&query_place_id=${ID}`)).toBe(ID);
  });
  it('link da busca que abre a avaliação', () => {
    expect(placeIdDoLink(`https://www.google.com/search?q=Loja#lrd=${A}:${B},3`)).toBe(ID);
  });
  it('recusa outro domínio', () => {
    expect(placeIdDoLink(CHEIO.replace('www.google.com', 'google.com.golpe.net'))).toBeNull();
    expect(ehLinkCurtoMaps('https://maps.app.goo.gl.golpe.net/x')).toBe(false);
    expect(ehLinkCurtoMaps('http://maps.app.goo.gl/x')).toBe(false);
  });
  it('destino: converte, recusa o que não identifica e mantém o link oficial', () => {
    expect(montarDestinoUrl('google_reviews', CHEIO)).toBe(`https://search.google.com/local/writereview?placeid=${ID}`);
    for (const v of ['https://maps.app.goo.gl/abc', 'maps.app.goo.gl/abc', 'https://www.google.com/maps/search/padaria', 'https://share.google/abc', 'https://g.co/kgs/abc', 'https://www.google.com/search?q=padaria']) {
      expect(() => montarDestinoUrl('google_reviews', v)).toThrow(DestinoInvalido);
    }
    expect(montarDestinoUrl('google_reviews', 'https://g.page/r/ABC/review')).toBe('https://g.page/r/ABC/review');
  });
  it('texto compartilhado: separa o link e ignora o que não é do Maps', () => {
    expect(linkCompartilhado('Loja X\nRua A, 10\nhttps://maps.app.goo.gl/abc?g_st=ic')).toBe('https://maps.app.goo.gl/abc?g_st=ic');
    expect(linkCompartilhado(CHEIO)).toBe(CHEIO);
    const comApostrofo = CHEIO.replace('/place/', "/place/D'Avila+");
    expect(linkCompartilhado(comApostrofo)).toBe(comApostrofo);
    expect(linkCompartilhado('(https://maps.app.goo.gl/abc).')).toBe('https://maps.app.goo.gl/abc');
    for (const v of ['', undefined, ['x'], 'javascript:alert(1)', 'https://golpe.net/maps', 'http://maps.app.goo.gl/a']) expect(linkCompartilhado(v)).toBe('');
  });
  it('login devolve ao painel com o link recebido', () => {
    const n = `/painel/configurar?link=${encodeURIComponent(CHEIO)}`;
    expect(destinoSeguro(n)).toBe(n);
    for (const q of ['Loja%20(Centro)', 'Loja...X', 'https://maps.app.goo.gl/a?g_st=ic']) expect(destinoSeguro(`/painel/configurar?link=${q}`)).toBe(`/painel/configurar?link=${q}`);
    for (const v of ['//x.com', 'https://x.com', '/painel/..//x', '/painel//x', '/painel/../r', '/painel\\x', '/painelx', '/painel?a=\\x', '/painel?a= b', '/r/AAAA']) expect(destinoSeguro(v)).toBe('/painel');
  });
  it('link curto segue só o Google', async () => {
    const f = vi.fn(async () => new Response(null, { status: 302, headers: { location: CHEIO } }));
    vi.stubGlobal('fetch', f);
    expect(await resolverLinkCurto('https://maps.app.goo.gl/abc')).toEqual({ placeId: ID, nome: 'Loja' });
    const g = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/' } }));
    vi.stubGlobal('fetch', g);
    expect(await resolverLinkCurto('https://maps.app.goo.gl/abc')).toBeNull();
    expect(g).toHaveBeenCalledTimes(1);
  });
});
