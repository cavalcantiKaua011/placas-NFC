/**
 * Para onde ir depois do login. Só aceita caminhos internos do painel:
 * nunca uma URL externa (evita redirecionamento aberto).
 */
export function destinoSeguro(next: string | null | undefined): string {
  // As checagens de '//' e '..' valem para o caminho; a consulta pode trazer um link do Maps.
  const m = /^(\/painel(?:\/[\w\-./]*)?)(\?[\w\-=&%.!~*+()':/?@,]*)?$/.exec(next ?? '');
  if (!next || !m || m[1].includes('//') || m[1].includes('..')) return '/painel';
  return next;
}
