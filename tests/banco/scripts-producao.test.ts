import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ADMIN, como, lerSql, migrar, novoBanco } from './pg';

/** Último resultado de um script com várias instruções (o que o SQL Editor mostra). */
async function rodar<T>(db: PGlite, arquivo: string): Promise<T[]> {
  const res = await db.exec(lerSql(arquivo));
  return res[res.length - 1].rows as T[];
}

type Linha = { ordem: number; checagem: string; resultado: string };

let db: PGlite;

beforeAll(async () => {
  db = await novoBanco();
  await migrar(db, 'migrations/001_schema_inicial.sql', 'migrations/002_reestruturacao.sql');
  await db.exec(`insert into public.admins (user_id) values ('${ADMIN}');`);
  await como(db, 'authenticated', ADMIN, async () => {
    await db.exec(`
      insert into public.plaquinhas (status) select 'aguardando' from generate_series(1, 20);
      update public.plaquinhas set url_permanente = 'https://plaquinhas.exemplo.com.br/r/' || codigo_publico;
      insert into public.clientes (nome_empresa) values ('Cliente Teste');
      with alvo as (select id from public.plaquinhas order by codigo limit 3)
      insert into public.configuracoes (plaque_id, destino_tipo, destino_valor, destino_url)
      select id, 'site', 'https://destino.exemplo.com.br', 'https://destino.exemplo.com.br' from alvo;
      update public.plaquinhas set status = 'ativa', cliente_id = (select id from public.clientes limit 1)
       where id in (select plaque_id from public.configuracoes);
    `);
  });
  const ativo = (await db.query<{ c: string }>(`select codigo_publico c from public.plaquinhas where status = 'ativa' limit 1`)).rows[0].c;
  await como(db, 'anon', null, () => db.query(`select * from public.resolver_redirect($1, 'h', 'mobile')`, [ativo]));
}, 60_000);

describe('roteiro de publicação: cópia → checagem → 003 → comparação', () => {
  it('a checagem acusa PARAR enquanto não há cópia de segurança', async () => {
    const r = await rodar<Linha>(db, 'preflight_003.sql');
    expect(r.find((l) => l.ordem === 10)?.resultado).toBe('PARAR');
    expect(r.filter((l) => l.ordem !== 10).every((l) => l.resultado === 'ok')).toBe(true);
  });

  it('a cópia de segurança confere com as tabelas vivas', async () => {
    const r = await rodar<{ tabela: string; resultado: string }>(db, 'backup_pre_003.sql');
    expect(r).toHaveLength(6);
    expect(r.every((l) => l.resultado === 'igual')).toBe(true);
  });

  it('rodar a cópia de novo falha sem sobrescrever a primeira', async () => {
    await expect(db.exec(lerSql('backup_pre_003.sql'))).rejects.toThrow(/already exists|já existe/);
    await db.exec('rollback').catch(() => undefined);
    expect((await db.query<{ n: number }>('select count(*)::int n from backup_pre_003.plaquinhas')).rows[0].n).toBe(20);
  });

  it('com a cópia feita, a checagem fica toda "ok"', async () => {
    const r = await rodar<Linha>(db, 'preflight_003.sql');
    expect(r.filter((l) => l.resultado !== 'ok')).toEqual([]);
  });

  it('depois da 003 e de leituras novas, a comparação fica toda "ok"', async () => {
    await migrar(db, 'migrations/003_lotes_nfc.sql');
    const ativo = (await db.query<{ c: string }>(`select codigo_publico c from public.plaquinhas where status = 'ativa' limit 1`)).rows[0].c;
    await como(db, 'anon', null, () => db.query(`select * from public.resolver_redirect($1, 'h2', 'mobile')`, [ativo]));
    const r = await rodar<Linha & { qtd_problema: number | null }>(db, 'pos_003_comparacao.sql');
    expect(r.filter((l) => l.ordem < 100 && l.resultado !== 'ok')).toEqual([]);
    expect(r.find((l) => l.ordem === 101)?.resultado).toBe('1');
  });

  it('a comparação acusa se um destino ou status antigo tivesse sido alterado', async () => {
    await db.exec(`update public.configuracoes set destino_url = 'https://outro.exemplo.com.br'
                    where plaque_id = (select plaque_id from public.configuracoes limit 1)`);
    const r = await rodar<Linha>(db, 'pos_003_comparacao.sql');
    expect(r.find((l) => l.ordem === 6)?.resultado).toBe('PROBLEMA');
  });

  it('com a 003 já aplicada, a checagem acusa PARAR (não roda duas vezes)', async () => {
    const r = await rodar<Linha>(db, 'preflight_003.sql');
    expect(r.find((l) => l.ordem === 4)?.resultado).toBe('PARAR');
    expect(r.find((l) => l.ordem === 6)?.resultado).toBe('PARAR');
  });
});
