import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

/**
 * Postgres de verdade (PGlite, em memória) para testar as migrações SQL.
 * Simula o mínimo do Supabase: schema auth, papéis anon/authenticated, auth.uid() e auth.jwt().
 */
const raiz = fileURLToPath(new URL('../../supabase/', import.meta.url));

export const lerSql = (arquivo: string) =>
  readFileSync(raiz + arquivo, 'utf8')
    // pgcrypto só era usado por gen_random_uuid(), nativo desde o Postgres 13.
    .replace(/create extension if not exists pgcrypto;/i, '');

export const ADMIN = '11111111-1111-1111-1111-111111111111';
export const INTRUSO = '22222222-2222-2222-2222-222222222222';

export async function novoBanco() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable
      as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    insert into auth.users values ('${ADMIN}', 'admin@teste.local'), ('${INTRUSO}', 'intruso@teste.local');
  `);
  return db;
}

export async function migrar(db: PGlite, ...arquivos: string[]) {
  for (const a of arquivos) await db.exec(lerSql(a));
}

/** Executa como um papel do Supabase (com RLS), e volta ao dono do banco no fim. */
export async function como<T>(db: PGlite, papel: 'anon' | 'authenticated', uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set request.jwt.claim.sub = '${uid ?? ''}'; set role ${papel};`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; set request.jwt.claim.sub = '';`);
  }
}

export const integridade = async (db: PGlite) =>
  (await db.query<{ tipo: string; item: string; valor: string }>(lerSql('verificacao_integridade.sql'))).rows;
