// Dados do projeto Supabase. Onde encontrar:
// Supabase > Project Settings > API Keys (a URL fica em Data API ou no topo da página do projeto).
window.FAQ_CONFIG = {
  url: 'COLE-AQUI-A-PROJECT-URL',      // ex.: https://abcdefghijklmnop.supabase.co
  chave: 'COLE-AQUI-A-PUBLISHABLE-KEY' // começa com sb_publishable_ (ou use a chave "anon public")
};
// Esta chave é pública por natureza: quem protege os dados são as regras do banco
// (arquivo 01-estrutura.sql). NUNCA coloque aqui a chave "secret" ou "service_role".
