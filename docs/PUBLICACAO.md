# Publicação da versão 3 (lotes, NFC, iPhone) em produção

Ordem obrigatória. Não pule etapas. Se qualquer verificação disser **PARAR**, **DIFERENTE** ou **PROBLEMA**,
não siga: guarde a saída e investigue.

Princípios: nenhuma linha existente é apagada ou reescrita; nenhum código, URL, destino ou status muda; nenhum lote é
criado automaticamente; clientes reais nunca são usados como teste.

## 1. Cópia de segurança (Supabase → SQL Editor)
1. Se o plano tiver backups (Database → Backups), confirme que existe um backup de hoje. No plano gratuito não há
   download pelo painel; a cópia abaixo cobre a migração.
2. Rode `supabase/backup_pre_003.sql`. Ele cria o schema `backup_pre_003` (cópia de admins, clientes, plaquinhas,
   configuracoes, acessos, plaquinha_eventos e da sequência) e, no fim, compara a cópia com as tabelas vivas.
3. Todas as 6 linhas têm de dizer **igual**. Guarde a saída.

A cópia não fica exposta pela API (o Supabase só expõe `public`). Recuperação, se um dia for preciso, linha a linha
e sem apagar nada: `insert into public.<tabela> select * from backup_pre_003.<tabela> on conflict do nothing;`.

## 2. Auditoria antes
1. Rode `supabase/verificacao_integridade.sql` e guarde a saída (contagens, impressões digitais e problemas).
2. Rode `supabase/preflight_003.sql`. As 10 linhas têm de dizer **ok**. Ela confere: 002 aplicada, funções
   existentes, colunas de `vw_plaquinhas` na ordem da 002, nome da restrição do histórico, nenhuma 003 parcial,
   códigos sem repetição e cópia de segurança feita.

## 3. Migração 003
Rode `supabase/migrations/003_lotes_nfc.sql` uma única vez. Ela roda inteira numa transação: se der erro, nada é
gravado. Por que é segura:
- só cria tabelas, colunas (vazias ou com padrão `false`), índices, funções, triggers e views;
- o único `insert` copia os códigos existentes para `codigos_emitidos` (`on conflict do nothing`);
- não há `delete`, `truncate`, `drop table` nem `update` em dados existentes;
- `resolver_redirect()` (a rota pública) não muda; o site antigo continua funcionando com o banco migrado.

## 4. Auditoria depois
1. Rode `supabase/pos_003_comparacao.sql`. As linhas 1 a 11 têm de dizer **ok**. Ela compara linha por linha com a
   cópia: nenhuma plaquinha, cliente, destino, acesso, evento ou administrador sumiu ou mudou. Ignora só o
   esperado: as colunas novas, e leituras que clientes fizerem durante a janela (informadas na linha 101).
2. Rode `supabase/verificacao_integridade.sql` de novo. As contagens de plaquinhas, clientes e destinos e as
   impressões digitais de clientes e destinos têm de ser **idênticas** às de antes. As de plaquinhas e acessos só
   podem mudar se houve leitura real no meio (a comparação do passo 1 já prova isso).

Terminar sem erro **não** basta: a migração só está aprovada com os passos 1 e 2 conferidos.

## 5. Deploy
1. Variáveis na Vercel (sem abrir os valores): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_SITE_URL` (domínio de produção, igual ao que está nos QR já impressos), `IP_HASH_SALT`; `DEMO_MODE`
   ausente ou `false`.
2. Merge de `evolucao-v3` em `main` → a Vercel publica.
3. Rollback do site, se preciso: Vercel → Deployments → deploy anterior → **Instant Rollback**. O banco **não** é
   revertido (a 003 é compatível com o site antigo). `supabase/reversao/003_reversao.sql` existe, mas só deve ser
   usado com decisão explícita e depois de exportar lotes criados.

## 6. Testes em produção
### Plaquinhas já vendidas (somente leitura)
Abrir `/r/CODIGO` de algumas plaquinhas ativas em janela anônima, em outro navegador e em outro celular, e
recarregar. Tem de ir ao **mesmo destino** de antes. Não editar, desativar nem reconfigurar.

### Plaquinha de teste (nunca de cliente)
1. Criar **uma** plaquinha avulsa ("Nova plaquinha", quantidade 1) ou um lote pequeno identificado como teste.
2. Configurar com um cliente chamado `TESTE INTERNO` e destino do próprio site da KR Code.
3. iPhone: ler o QR pela câmera do iPhone; no painel, "Escanear" e "Ler de uma foto"; gravar o chip pelo NFC Tools e
   marcar "Gravei pelo aplicativo e testei"; aproximar o chip → abre o destino.
4. Android: ler o QR; "Gravar chip agora" no Chrome; aproximar o chip → abre o destino.
5. Abrir o link num aparelho que nunca acessou → mesmo destino.
6. Lote de teste: gerar arquivo → conferência íntegra, nome com `NAO-ENVIAR` (modelo 12 cm) → CSV com os mesmos
   códigos → gerar de novo → mesmos códigos.
7. Ao terminar: **desativar** (não excluir) a plaquinha de teste.
