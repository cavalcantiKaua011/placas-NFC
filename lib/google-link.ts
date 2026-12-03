/** Converte link do Google Maps em Place ID, sem API e sem custo. Funciona no navegador e no servidor. */

const HOST_GOOGLE = /^(www\.|maps\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/;
const PLACE_ID = /^ChIJ[\w-]{10,}$/;

function bytesLE(hex: string): number[] {
  const h = hex.slice(2).padStart(16, '0');
  return Array.from({ length: 8 }, (_, i) => parseInt(h.slice(14 - i * 2, 16 - i * 2), 16));
}

/** O Place ID "ChIJ" é o par 0xA:0xB do Maps codificado em base64url. */
export function placeIdDoPar(a: string, b: string): string {
  const bytes = [0x0a, 0x12, 0x09, ...bytesLE(a), 0x11, ...bytesLE(b)];
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function lerUrl(v: string): URL | null {
  try {
    const t = v.trim();
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null;
  } catch {
    return null;
  }
}

export function ehLinkCurtoMaps(v: string): boolean {
  const u = lerUrl(v);
  return !!u && (u.hostname === 'maps.app.goo.gl' || (u.hostname === 'goo.gl' && u.pathname.startsWith('/maps/')));
}

export function ehLinkMaps(v: string): boolean {
  const u = lerUrl(v);
  return !!u && HOST_GOOGLE.test(u.hostname) && (u.pathname.startsWith('/maps') || u.hostname.startsWith('maps.'));
}

/** Completa o https:// que faltar. */
export function normalizarLink(v: string): string {
  return lerUrl(v)?.toString() ?? v.trim();
}

/** Links do Google que abrem busca ou compartilhamento, não as estrelas. */
export function ehLinkGoogleSemEstrelas(v: string): boolean {
  const u = lerUrl(v);
  if (!u) return false;
  return (
    ehLinkCurtoMaps(v) || ehLinkMaps(v) || u.hostname === 'share.google' || (u.hostname === 'g.co' && u.pathname.startsWith('/kgs')) ||
    (HOST_GOOGLE.test(u.hostname) && u.pathname === '/search')
  );
}

/** Nome que aparece no link /maps/place/NOME, para conferência. */
export function nomeNoLink(v: string): string | null {
  const m = ehLinkMaps(v) ? /^\/maps\/place\/([^/@]+)/.exec(lerUrl(v)!.pathname) : null;
  try {
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
  } catch {
    return null;
  }
}

/** Place ID do comércio aberto no link, ou null se o link não identificar exatamente um. */
export function placeIdDoLink(v: string): string | null {
  const u = lerUrl(v);
  if (!u) return null;
  const lrd = HOST_GOOGLE.test(u.hostname) ? /^#lrd=(0x[0-9a-f]{1,16}):(0x[0-9a-f]{1,16})(?=,|$)/i.exec(u.hash) : null;
  if (lrd) return placeIdDoPar(lrd[1], lrd[2]);
  if (!ehLinkMaps(v)) return null;
  const direto = u.searchParams.get('query_place_id') ?? /^place_id:(.+)$/.exec(u.searchParams.get('q') ?? '')?.[1] ?? '';
  if (PLACE_ID.test(direto)) return direto;
  const par = /^(0x[0-9a-f]{1,16}):(0x[0-9a-f]{1,16})$/i.exec(u.searchParams.get('ftid') ?? '');
  if (par) return placeIdDoPar(par[1], par[2]);
  if (!u.pathname.startsWith('/maps/place/')) return null;
  let caminho: string;
  try {
    caminho = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  // Mais de um lugar no link: recusa, para nunca apontar a placa ao comércio errado.
  const ids = new Set([...caminho.matchAll(/!1s(0x[0-9a-f]{1,16}):(0x[0-9a-f]{1,16})(?![0-9a-f])/gi)].map((m) => placeIdDoPar(m[1], m[2])));
  return ids.size === 1 ? [...ids][0] : null;
}

/** Acha o link do Maps no texto compartilhado pelo celular (pode vir com nome e endereço junto). */
export function linkCompartilhado(texto: unknown): string {
  if (typeof texto !== 'string') return '';
  const urls = texto.slice(0, 4000).match(/https:\/\/[^\s"<>]+/gi) ?? [];
  return urls.map((u) => u.replace(/[.,;:)']+$/, '')).find((u) => u.length <= 2048 && (ehLinkCurtoMaps(u) || ehLinkMaps(u))) ?? '';
}
