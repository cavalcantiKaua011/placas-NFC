import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ADMIN, INTRUSO, migrar, novoBanco } from './pg';

let db: PGlite;
let codigoAtivo: string;

/** Executa como usuário logado, com o nível de autenticação (aal) no token, como o Supabase faz. */
async function logado<T>(uid: string, aal: 'aal1' | 'aal2' | null, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [
    uid,
    aal ? JSON.stringify({ sub: uid, aal }) : '',
  ]);
  await db.exec('set role authenticated;');
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; set request.jwt.claim.sub = ''; set request.jwt.claims = '';`);
  }
}

const isAdmin = async () => (await db.query<{ ok: boolean }>('select public.is_admin() as ok')).rows[0].ok;
const plaquinhasVisiveis = async () => (await db.query<{ n: number }>('select count(*)::int n from public.plaquinhas')).rows[0].n;

beforeAll(async () => {
  db = await novoBanco();
  await migrar(db, 'migrations/001_schema_inicial.sql', 'migrations/002_reestruturacao.sql', 'migrations/003_lotes_nfc.sql');
  await db.exec(`insert into public.admins (user_id) values ('${ADMIN}');`);
  await db.exec(`
    insert into public.plaquinhas (status) select 'aguardando' from generate_series(1, 3);
    insert into public.configuracoes (plaque_id, destino_tipo, destino_valor, destino_url)
      select id, 'site', 'https://destino.exemplo.com.br', 'https://destino.exemplo.com.br' from public.plaquinhas order by codigo limit 1;
    update public.plaquinhas set status = 'ativa' where id in (select plaque_id from public.configuracoes);
  `);
  codigoAtivo = (await db.query<{ c: string }>(`select codigo_publico c from public.plaquinhas where status = 'ativa'`)).rows[0].c;
  await migrar(db, 'migrations/004_is_admin_exige_aal2.sql');
}, 120_000);

describe('migração 004: is_admin() exige 2FA (aal2)', () => {
  it('admin só com senha (aal1) não é admin e não vê nada pela RLS', async () => {
    await logado(ADMIN, 'aal1', async () => {
      expect(await isAdmin()).toBe(false);
      expect(await plaquinhasVisiveis()).toBe(0);
    });
  });

  it('token sem a claim aal conta como aal1', async () => {
    await logado(ADMIN, null, async () => expect(await isAdmin()).toBe(false));
  });

  it('admin com 2FA (aal2) é admin e vê as plaquinhas', async () => {
    await logado(ADMIN, 'aal2', async () => {
      expect(await isAdmin()).toBe(true);
      expect(await plaquinhasVisiveis()).toBe(3);
    });
  });

  it('usuário fora de public.admins continua barrado mesmo com aal2', async () => {
    await logado(INTRUSO, 'aal2', async () => {
      expect(await isAdmin()).toBe(false);
      expect(await plaquinhasVisiveis()).toBe(0);
    });
  });

  it('admin com aal1 não consegue alterar o destino de uma plaquinha', async () => {
    await logado(ADMIN, 'aal1', async () => {
      const r = await db.query(`update public.configuracoes set destino_url = 'https://golpe.exemplo.com' returning 1`);
      expect(r.rows).toHaveLength(0);
    });
    const destino = (await db.query<{ u: string }>('select destino_url u from public.configuracoes')).rows[0].u;
    expect(destino).toBe('https://destino.exemplo.com.br');
  });

  it('a rota pública (visitante anônimo) continua redirecionando', async () => {
    await db.exec(`set request.jwt.claim.sub = ''; set role anon;`);
    try {
      const r = await db.query<{ status: string; destino_url: string }>('select * from public.resolver_redirect($1, $2, $3)', [codigoAtivo, 'h', 'ios']);
      expect(r.rows[0]).toMatchObject({ status: 'ativa', destino_url: 'https://destino.exemplo.com.br' });
    } finally {
      await db.exec('reset role;');
    }
  });

  it('a reversão devolve o comportamento da 002 (aal1 volta a ser admin)', async () => {
    await migrar(db, 'reversao/004_reversao.sql');
    await logado(ADMIN, 'aal1', async () => expect(await isAdmin()).toBe(true));
    await logado(INTRUSO, 'aal2', async () => expect(await isAdmin()).toBe(false));
    await migrar(db, 'migrations/004_is_admin_exige_aal2.sql');
    await logado(ADMIN, 'aal1', async () => expect(await isAdmin()).toBe(false));
  });
});
