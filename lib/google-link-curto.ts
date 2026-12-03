import 'server-only';
import { ehLinkCurtoMaps, nomeNoLink, normalizarLink, placeIdDoLink } from './google-link';

/** Segue só redirecionamentos de link curto do Maps; nunca acessa outro endereço. */
export async function resolverLinkCurto(link: string): Promise<{ placeId: string; nome: string | null } | null> {
  let atual = normalizarLink(link);
  const signal = AbortSignal.timeout(8000); // prazo total
  for (let i = 0; i < 4; i++) {
    const id = placeIdDoLink(atual);
    if (id) return { placeId: id, nome: nomeNoLink(atual) };
    if (!ehLinkCurtoMaps(atual)) return null;
    const r = await fetch(atual, { redirect: 'manual', cache: 'no-store', signal });
    const loc = r.headers.get('location');
    if (!loc) return null;
    atual = new URL(loc, atual).toString();
  }
  const id = placeIdDoLink(atual);
  return id ? { placeId: id, nome: nomeNoLink(atual) } : null;
}
