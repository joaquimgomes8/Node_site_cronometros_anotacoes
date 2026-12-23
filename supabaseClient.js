/* ══════════════════════════════════════
    CONFIGURAÇÃO DO SUPABASE
    Os valores vêm do servidor (variáveis de
    ambiente) através de /supabase-config.js,
    servido antes deste arquivo no HTML.
    Nunca cole a chave neste arquivo.
══════════════════════════════════════ */

const config = window.__SUPABASE_CONFIG__ || {};

const SUPABASE_URL = config.url || "";
const SUPABASE_ANON_KEY = config.anonKey || "";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
        "[supabaseClient.js] Configuração do Supabase ausente. " +
        "Defina SUPABASE_URL e SUPABASE_ANON_KEY nas variáveis de ambiente do servidor."
    );
}

if (!window.supabase) {
    throw new Error(
        "[supabaseClient.js] A biblioteca do Supabase não carregou. " +
        "Confira se o <script src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0'></script> " +
        "está incluído ANTES deste arquivo no HTML."
    );
}

// Cliente do Supabase usado em login.html e criar_conta.html.
// Chamado de 'sb' (e não 'supabase') de propósito, para não colidir
// com o objeto global window.supabase da biblioteca.
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
