import 'server-only';
import { ehLinkCurtoMaps, normalizarLink, placeIdDoLink } from './google-link';

/** Segue só redirecionamentos de link curto do Maps; nunca acessa outro endereço. */
export async function resolverLinkCurto(link: string): Promise<string | null> {
  let atual = normalizarLink(link);
  const signal = AbortSignal.timeout(8000); // prazo total
  for (let i = 0; i < 4; i++) {
    const id = placeIdDoLink(atual);
    if (id) return id;
    if (!ehLinkCurtoMaps(atual)) return null;
    const r = await fetch(atual, { redirect: 'manual', cache: 'no-store', signal });
    const loc = r.headers.get('location');
    if (!loc) return null;
    atual = new URL(loc, atual).toString();
  }
  return placeIdDoLink(atual);
}
