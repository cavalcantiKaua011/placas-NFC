import 'server-only';
import type { Lugar } from './types';

export class GoogleIndisponivel extends Error {}

const PLACE_ID = /^ChIJ[\w-]{10,}$/; // mesmo formato aceito em lib/destino.ts

/** Exemplos usados só na demonstração sem chave. */
const EXEMPLOS: Lugar[] = [
  { placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4', nome: 'Google Sydney (exemplo do Google)', endereco: 'Pirrama Road, Pyrmont, Austrália' },
  { placeId: 'ChIJEXEMPLO_FICTICIO_01', nome: 'Padaria Exemplo - Centro (fictícia)', endereco: 'Rua Exemplo, 100 - Centro' },
  { placeId: 'ChIJEXEMPLO_FICTICIO_02', nome: 'Padaria Exemplo - Praia (fictícia)', endereco: 'Av. Exemplo, 200 - Praia' },
];

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function buscarExemplos(q: string): Lugar[] {
  return EXEMPLOS.filter((l) => semAcento(`${l.nome} ${l.endereco}`).includes(semAcento(q)));
}

/** Consulta o Google (Places API New, Autocomplete). A chave nunca sai do servidor. */
export async function buscarNoGoogle(q: string, chave: string): Promise<Lugar[]> {
  let res: Response;
  try {
    res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': chave,
        'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat',
      },
      body: JSON.stringify({
        input: q,
        languageCode: 'pt-BR',
        includedRegionCodes: ['br'],
        includedPrimaryTypes: ['establishment'],
        includePureServiceAreaBusinesses: true,
      }),
    });
  } catch {
    throw new GoogleIndisponivel('O Google não respondeu. Tente de novo ou cole o link abaixo.');
  }
  if (!res.ok) {
    console.error('[google-busca] status', res.status);
    throw new GoogleIndisponivel('A busca do Google falhou (chave ou limite). Cole o link abaixo.');
  }
  const dados = await res.json().catch(() => {
    throw new GoogleIndisponivel('O Google não respondeu. Tente de novo ou cole o link abaixo.');
  });
  return (dados.suggestions ?? []).flatMap((s: any): Lugar[] => {
    const p = s?.placePrediction;
    const nome = p?.structuredFormat?.mainText?.text;
    if (!PLACE_ID.test(p?.placeId ?? '') || !nome) return [];
    return [{ placeId: p.placeId, nome, endereco: p.structuredFormat.secondaryText?.text ?? '' }];
  });
}
