/* ══════════════════════════════════════
    NOTAS — versão com Supabase
══════════════════════════════════════ */
const notasContainer = document.getElementById('notas-container');
const statusNotas = document.querySelector('.notes-footer p');

let usuarioAtual = null;
let salvamentoPendente = null;
let filaSalvamentos = Promise.resolve();
let sincronizacaoDisponivel = false;
let idsNotasRemotas = new Set();

function definirStatusNotas(texto, estado = 'salvo') {
  statusNotas.textContent = texto;
  statusNotas.dataset.state = estado;
}

function chaveUsuario(nome) {
  return `workspace:${usuarioAtual.id}:${nome}`;
}

function gerarId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (caractere) => {
    const aleatorio = Math.floor(Math.random() * 16);
    return (caractere === 'x' ? aleatorio : (aleatorio & 0x3) | 0x8).toString(16);
  });
}

function lerArrayLocal(chave) {
  try {
    const dados = JSON.parse(localStorage.getItem(chave) || '[]');
    return Array.isArray(dados) ? dados : [];
  } catch (erro) {
    console.error(`Falha ao ler ${chave} do armazenamento local:`, erro);
    definirStatusNotas('Não foi possível ler os dados deste dispositivo.', 'erro');
    return [];
  }
}

function lerFlagLocal(chave) {
  try {
    return localStorage.getItem(chave) === 'true';
  } catch (erro) {
    console.error(`Falha ao ler o estado local ${chave}:`, erro);
    return false;
  }
}

function marcarNotasInicializadas() {
  try {
    localStorage.setItem(chaveUsuario('notas_inicializadas'), 'true');
  } catch (erro) {
    console.warn('Não foi possível registrar a inicialização das notas:', erro);
  }
}

// ─── INIT: pega o usuário logado ───
async function initUsuario() {
  try {
    const { data: { user }, error } = await sb.auth.getUser();
    if (error || !user) {
      window.location.href = 'login.html';
      return false;
    }
    usuarioAtual = user;
    return true;
  } catch (erro) {
    console.error('Falha ao validar a sessão:', erro);
    window.location.href = 'login.html';
    return false;
  }
}

function salvarNotasLocalmente(marcarPendente = true) {
  if (!usuarioAtual) return false;

  const notas = [...notasContainer.querySelectorAll('.nota-card')].map((card, ordem) => ({
    id: card.dataset.noteId,
    titulo: card.querySelector('.nota-titulo').value,
    texto: card.querySelector('.nota-texto').innerHTML,
    cor: card.querySelector('input[type="color"]').value,
    ordem,
  }));

  try {
    localStorage.setItem(chaveUsuario('notas'), JSON.stringify(notas));
    if (marcarPendente) localStorage.setItem(chaveUsuario('notas_pendentes'), 'true');
    definirStatusNotas(
      sincronizacaoDisponivel ? 'Salvando...' : 'Salvo neste dispositivo',
      sincronizacaoDisponivel ? 'pendente' : 'salvo'
    );
    return true;
  } catch (erro) {
    console.error('Falha ao salvar notas neste dispositivo:', erro);
    definirStatusNotas('Falha ao salvar neste dispositivo.', 'erro');
    return false;
  }
}

async function salvarNotasNoSupabase() {
  if (!usuarioAtual || !sincronizacaoDisponivel) return;

  const payload = [...notasContainer.querySelectorAll('.nota-card')].map((card, ordem) => ({
    id: card.dataset.noteId,
    user_id: usuarioAtual.id,
    titulo: card.querySelector('.nota-titulo').value,
    texto: card.querySelector('.nota-texto').innerHTML,
    cor: card.querySelector('input[type="color"]').value,
    ordem,
    updated_at: new Date().toISOString(),
  }));
  const idsAtuais = new Set(payload.map((nota) => nota.id));

  if (payload.length > 0) {
    const { error } = await sb.from('notas').upsert(payload, { onConflict: 'id' });
    if (error) throw error;
  }

  const idsExcluidos = [...idsNotasRemotas].filter((id) => !idsAtuais.has(id));
  if (idsExcluidos.length > 0) {
    const { error } = await sb
      .from('notas')
      .delete()
      .eq('user_id', usuarioAtual.id)
      .in('id', idsExcluidos);
    if (error) throw error;
  }

  idsNotasRemotas = idsAtuais;
  try {
    localStorage.removeItem(chaveUsuario('notas_pendentes'));
  } catch (erro) {
    console.warn('Não foi possível limpar o marcador de sincronização:', erro);
  }
  definirStatusNotas('Sincronizado', 'salvo');
}

function salvarNotas() {
  salvarNotasLocalmente();
  clearTimeout(salvamentoPendente);
  salvamentoPendente = setTimeout(() => {
    if (!sincronizacaoDisponivel) return;
    filaSalvamentos = filaSalvamentos
      .catch(() => {})
      .then(salvarNotasNoSupabase)
      .catch((erro) => {
        console.error('Falha ao sincronizar notas:', erro);
        definirStatusNotas('Falha ao sincronizar; dados mantidos neste dispositivo.', 'erro');
      });
  }, 500);
}

// ─── CARREGAR ───
async function carregarNotas() {
  const chaveNotas = chaveUsuario('notas');
  let cacheExiste = false;
  try {
    cacheExiste = localStorage.getItem(chaveNotas) !== null;
  } catch (erro) {
    console.error('Falha ao verificar o cache local de notas:', erro);
  }
  const cacheLocal = lerArrayLocal(chaveNotas);
  const possuiAlteracoesPendentes = lerFlagLocal(chaveUsuario('notas_pendentes'));

  try {
    const { data, error } = await sb
      .from('notas')
      .select('id, titulo, texto, cor, ordem')
      .eq('user_id', usuarioAtual.id)
      .order('ordem', { ascending: true });
    if (error) throw error;

    sincronizacaoDisponivel = true;
    idsNotasRemotas = new Set(data.map((nota) => nota.id));

    if (possuiAlteracoesPendentes && cacheExiste) {
      marcarNotasInicializadas();
      cacheLocal.forEach((nota) => adicionarNota(nota, false));
      salvarNotas();
      return;
    }

    if (data.length > 0) {
      marcarNotasInicializadas();
      data.forEach((nota) => adicionarNota(nota, false));
      salvarNotasLocalmente(false);
      definirStatusNotas('Sincronizado', 'salvo');
      return;
    }

    const cacheLegado = cacheLocal.length > 0 ? [] : lerArrayLocal('notas_cards');
    const notasLocais = cacheLocal.length > 0 ? cacheLocal : cacheLegado;
    if (notasLocais.length > 0) {
      const origem = cacheLocal.length > 0 ? 'deste usuário' : 'antigo deste dispositivo';
      if (possuiAlteracoesPendentes || confirm(`Foram encontradas notas do armazenamento ${origem}. Deseja importá-las para esta conta?`)) {
        marcarNotasInicializadas();
        notasLocais.forEach((nota) => adicionarNota(nota, false));
        salvarNotas();
        return;
      }
      marcarNotasInicializadas();
    }

    if (!lerFlagLocal(chaveUsuario('notas_inicializadas'))) {
      marcarNotasInicializadas();
      adicionarNota();
      return;
    }
    definirStatusNotas('Nenhuma nota salva.', 'salvo');
  } catch (erro) {
    sincronizacaoDisponivel = false;
    console.error('Falha ao carregar notas do Supabase:', erro);
    cacheLocal.forEach((nota) => adicionarNota(nota, false));
    definirStatusNotas('Falha ao carregar do servidor; notas disponíveis neste dispositivo.', 'erro');
  }
}

/* ── RELÓGIO ── */
function atualizarRelogio() {
    const now = new Date();
    document.getElementById('clock-mini').textContent =
        now.toLocaleTimeString('pt-BR', { hour12: false });
}
atualizarRelogio();
setInterval(atualizarRelogio, 1000);

/* ── TEMA ── */
const btnTema = document.getElementById('btn-tema');
const htmlEl = document.documentElement;
const temaSalvo = localStorage.getItem('tema');
if (temaSalvo) htmlEl.setAttribute('data-theme', temaSalvo);
btnTema.addEventListener('click', () => {
    const novoTema = (htmlEl.getAttribute('data-theme') === 'light') ? 'dark' : 'light';
    htmlEl.setAttribute('data-theme', novoTema);
    localStorage.setItem('tema', novoTema);
});

/* ── ZEN ── */
const btnZen = document.getElementById('btn-zen');
btnZen.addEventListener('click', () => {
    document.body.classList.toggle('zen-active');
    btnZen.textContent = document.body.classList.contains('zen-active') ? '⊞ Sair' : '⊡ Zen';
});

/* ══════════════════════════════════════
    CÓPIA DE IMAGEM — estado global
══════════════════════════════════════ */
let imagemSelecionadaGlobal = null;
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_IMAGE_DATA_URL_LENGTH = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 128;

function selecionarImagemGlobal(img) {
    // Remove seleção anterior
    if (imagemSelecionadaGlobal && imagemSelecionadaGlobal !== img) {
        imagemSelecionadaGlobal.classList.remove('selecionada');
    }
    imagemSelecionadaGlobal = img;
    if (img) img.classList.add('selecionada');
}

function dataUrlParaBlob(dataUrl) {
    const match = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(dataUrl);
    if (!match || dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) return null;
    try {
        const binary = atob(match[2]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new Blob([bytes], { type: `image/${match[1].toLowerCase()}` });
    } catch (erro) {
        console.warn('Data URL de imagem inválida:', erro);
        return null;
    }
}

// Ctrl+C global: se há imagem selecionada, copia ela para o clipboard
document.addEventListener('keydown', async (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'c' && imagemSelecionadaGlobal) {
        const blob = dataUrlParaBlob(imagemSelecionadaGlobal.src);
        if (!blob) return;

        // Verifica suporte à ClipboardItem (Chrome 76+, Edge 79+)
        if (typeof ClipboardItem === 'undefined') {
            alert('Seu navegador não suporta cópia de imagem via teclado. Use Chrome ou Edge.');
            return;
        }

        try {
            e.preventDefault();
            await navigator.clipboard.write([
                new ClipboardItem({ [blob.type]: blob })
            ]);
        } catch (err) {
            console.warn('Falha ao copiar imagem:', err);
        }
    }
});

// Clicou fora de qualquer imagem → deseleciona
document.addEventListener('click', (e) => {
    if (!e.target.closest('img.nota-imagem') && !e.target.closest('img[class*="nota"]')) {
        selecionarImagemGlobal(null);
    }
});

/* ══════════════════════════════════════
    NOTAS
══════════════════════════════════════ */
function inserirNoCursor(elemento, node) {
    elemento.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
        elemento.appendChild(node);
        return;
    }
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
}

function criarImagemNota(src) {
    const img = document.createElement('img');
    img.src = src;
    conectarImagemNota(img);
    return img;
}

function conectarImagemNota(img) {
    img.classList.add('nota-imagem');
    img.alt = 'Imagem colada';
    img.title = 'Clique para selecionar · Ctrl+C para copiar';
    img.draggable = false;

    img.addEventListener('click', (e) => {
        e.stopPropagation();
        selecionarImagemGlobal(img);
    });
}

function htmlParaTextoExport(html) {
    const temp = document.createElement('div');
    temp.innerHTML = sanitizarHtmlNota(html || '');
    temp.querySelectorAll('img').forEach(img => img.replaceWith('[imagem]'));
    return (temp.textContent || '').trim();
}

function sanitizarHtmlNota(html) {
    const documento = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const destino = document.createElement('div');

    function copiarNos(origem, alvo) {
        [...origem.childNodes].forEach((no) => {
            if (no.nodeType === Node.TEXT_NODE) {
                alvo.appendChild(document.createTextNode(no.nodeValue));
                return;
            }
            if (no.nodeType !== Node.ELEMENT_NODE) return;

            const elemento = no;
            if (elemento.tagName === 'BR') {
                alvo.appendChild(document.createElement('br'));
                return;
            }
            if (elemento.tagName === 'IMG') {
                const src = elemento.getAttribute('src') || '';
                if (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(src)
                    && src.length <= MAX_IMAGE_DATA_URL_LENGTH) {
                    alvo.appendChild(criarImagemNota(src));
                }
                return;
            }

            if (['B', 'STRONG', 'I', 'EM', 'U', 'S'].includes(elemento.tagName)) {
                const formatado = document.createElement(elemento.tagName.toLowerCase());
                alvo.appendChild(formatado);
                copiarNos(elemento, formatado);
                return;
            }

            const bloco = ['DIV', 'P', 'LI'].includes(elemento.tagName);
            if (bloco && alvo.lastChild && alvo.lastChild.nodeName !== 'BR') {
                alvo.appendChild(document.createElement('br'));
            }
            copiarNos(elemento, alvo);
            if (bloco && elemento.nextSibling) alvo.appendChild(document.createElement('br'));
        });
    }

    copiarNos(documento.body, destino);
    return destino.innerHTML;
}

function colarImagemNaNota(e, elemento) {
    const items = e.clipboardData?.items;
    if (!items) return false;

    for (const item of items) {
        if (!/^image\/(png|jpeg|gif|webp)$/i.test(item.type)) continue;

        e.preventDefault();
        const arquivo = item.getAsFile();
        if (!arquivo) return true;
        if (arquivo.size > MAX_IMAGE_BYTES) {
            alert('A imagem deve ter no máximo 1 MB.');
            return true;
        }

        const reader = new FileReader();
        reader.onload = (evento) => {
            if (typeof evento.target.result !== 'string') {
                definirStatusNotas('Não foi possível ler a imagem.', 'erro');
                return;
            }
            inserirNoCursor(elemento, criarImagemNota(evento.target.result));
            salvarNotas();
        };
        reader.onerror = () => {
            console.error('Falha ao ler imagem colada:', reader.error);
            definirStatusNotas('Não foi possível ler a imagem.', 'erro');
        };
        reader.readAsDataURL(arquivo);
        return true;
    }
    return false;
}

function adicionarNota(dados = null, persistir = true) {
    const card = document.createElement('div');
    card.classList.add('nota-card');
    card.dataset.noteId = dados?.id || gerarId();

    // Header
    const header = document.createElement('div');
    header.classList.add('nota-header');

    const titulo = document.createElement('input');
    titulo.type = 'text';
    titulo.classList.add('nota-titulo');
    titulo.placeholder = 'Sem título...';
    titulo.setAttribute('aria-label', 'Título da nota');
    if (dados) titulo.value = dados.titulo || '';
    titulo.addEventListener('input', salvarNotas);

    const headerActions = document.createElement('div');
    headerActions.classList.add('nota-header-actions');

    // Color swatch
    const swatch = document.createElement('div');
    swatch.classList.add('nota-color-swatch');
    const colorPicker = document.createElement('input');
    colorPicker.type = 'color';
    colorPicker.value = dados ? dados.cor : '#58a6ff';
    colorPicker.setAttribute('aria-label', 'Cor da nota');
    swatch.style.background = colorPicker.value;
    swatch.title = 'Cor do card';
    swatch.appendChild(colorPicker);
    colorPicker.addEventListener('input', () => {
        aplicarCorCard(card, colorPicker.value);
        swatch.style.background = colorPicker.value;
    });
    colorPicker.addEventListener('change', salvarNotas);

    // Delete btn
    const btnExcluir = document.createElement('button');
    btnExcluir.className = 'btn btn-ghost btn-icon btn-danger';
    btnExcluir.title = 'Excluir nota';
    btnExcluir.setAttribute('aria-label', 'Excluir nota');
    btnExcluir.textContent = '✕';
    btnExcluir.addEventListener('click', () => {
        if (confirm('Excluir esta nota?')) { card.remove(); salvarNotas(); }
    });

    const btnMinimizar = document.createElement('button');
    btnMinimizar.className = 'btn btn-ghost btn-icon';
    btnMinimizar.title = 'Minimizar nota';
    btnMinimizar.setAttribute('aria-label', 'Minimizar nota');
    btnMinimizar.textContent = '−';
    btnMinimizar.addEventListener('click', () => {
        const minimizado = card.classList.toggle('minimizada');
        btnMinimizar.textContent = minimizado ? '+' : '−';
    });

    const btnSubir = criarBotaoMovimento(card, '↑', 'Mover nota para cima', notasContainer, salvarNotas);
    const btnDescer = criarBotaoMovimento(card, '↓', 'Mover nota para baixo', notasContainer, salvarNotas);
    headerActions.append(swatch, btnSubir, btnDescer, btnMinimizar, btnExcluir);
    header.append(titulo, headerActions);

    const texto = document.createElement('div');
    texto.classList.add('nota-texto');
    texto.contentEditable = 'true';
    texto.setAttribute('role', 'textbox');
    texto.setAttribute('aria-label', 'Conteúdo da nota');
    texto.setAttribute('aria-multiline', 'true');
    texto.setAttribute('data-placeholder', 'Digite aqui... Ctrl+V cola imagem · clique nela e Ctrl+C copia');
    if (dados?.texto) {
        texto.innerHTML = sanitizarHtmlNota(dados.texto);
        texto.querySelectorAll('img.nota-imagem').forEach(conectarImagemNota);
    }

    texto.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            document.execCommand('insertText', false, '\t');
            salvarNotas();
        }
    });
    texto.addEventListener('paste', (e) => {
        // Primeiro tenta colar imagem
        if (colarImagemNaNota(e, texto)) return;
        
        // Se não for imagem, cola apenas texto plano
        e.preventDefault();
        const textoPlano = e.clipboardData?.getData('text/plain') || '';
        if (textoPlano) {
            document.execCommand('insertText', false, textoPlano);
            if (persistir) salvarNotas();
        }
    });
    texto.addEventListener('drop', (e) => {
        e.preventDefault();
        const textoPlano = e.dataTransfer?.getData('text/plain') || '';
        if (textoPlano) {
            document.execCommand('insertText', false, textoPlano);
            salvarNotas();
        }
    });
    texto.addEventListener('input', salvarNotas);

    card.append(header, texto);
    if (dados) notasContainer.appendChild(card); else notasContainer.prepend(card);

    // Apply color
    aplicarCorCard(card, colorPicker.value);
    if (dados) {
        const sw = card.querySelector('.nota-color-swatch');
        if (sw) sw.style.background = dados.cor || '#58a6ff';
    }

    salvarNotas();
}

function criarBotaoMovimento(elemento, simbolo, titulo, container, salvar) {
    const botao = document.createElement('button');
    botao.className = 'btn btn-ghost btn-icon btn-movimento';
    botao.textContent = simbolo;
    botao.title = titulo;
    botao.setAttribute('aria-label', titulo);
    botao.addEventListener('click', () => {
        const irParaCima = simbolo === '↑';
        const vizinho = irParaCima ? elemento.previousElementSibling : elemento.nextElementSibling;
        if (!vizinho) return;
        if (irParaCima) container.insertBefore(elemento, vizinho);
        else container.insertBefore(elemento, vizinho.nextElementSibling);
        salvar();
    });
    return botao;
}

function aplicarCorCard(card, cor) {
    card.style.setProperty('--nota-cor', cor);
    card.querySelector('.nota-header').style.borderBottomColor = cor + '30';
}

/* ══════════════════════════════════════
    CRONÔMETROS
══════════════════════════════════════ */
let audioCtxAlerta = null;

function formatarTempo(totalSegundos) {
    const total = Math.max(0, Math.floor(Number(totalSegundos) || 0));
    const horas = Math.floor(total / 3600);
    const minutos = Math.floor((total % 3600) / 60);
    const segundos = total % 60;
    return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
}

function segundosDoTempo(valor) {
    const partes = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(String(valor || ''));
    if (!partes) return 0;
    const total = Number(partes[1]) * 3600 + Number(partes[2]) * 60 + Number(partes[3]);
    return Number.isSafeInteger(total) ? total : 0;
}

function segundosDaDuracao(valor) {
    const partes = String(valor || '').trim().split(':');
    if (partes.length < 1 || partes.length > 3 || partes.some((parte) => !/^\d+$/.test(parte))) return 0;
    const numeros = partes.map(Number);
    if (numeros.some((numero) => !Number.isSafeInteger(numero))) return 0;
    if (numeros.length > 1 && numeros[numeros.length - 1] > 59) return 0;
    if (numeros.length === 3 && numeros[1] > 59) return 0;
    const total = numeros.length === 3
        ? numeros[0] * 3600 + numeros[1] * 60 + numeros[2]
        : numeros.length === 2
            ? numeros[0] * 60 + numeros[1]
            : numeros[0];
    return Number.isSafeInteger(total) ? total : 0;
}

function tocarAlertaCronometro() {
    try {
        if (!audioCtxAlerta) {
            audioCtxAlerta = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtxAlerta.state === 'suspended') {
            audioCtxAlerta.resume();
        }

        const agora = audioCtxAlerta.currentTime;
        const beeps = [
            { freq: 880, inicio: 0, duracao: 0.12 },
            { freq: 880, inicio: 0.18, duracao: 0.12 },
            { freq: 1100, inicio: 0.36, duracao: 0.3 },
        ];

        beeps.forEach(({ freq, inicio, duracao }) => {
            const osc = audioCtxAlerta.createOscillator();
            const gain = audioCtxAlerta.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, agora + inicio);
            gain.gain.exponentialRampToValueAtTime(0.25, agora + inicio + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, agora + inicio + duracao);
            osc.connect(gain);
            gain.connect(audioCtxAlerta.destination);
            osc.start(agora + inicio);
            osc.stop(agora + inicio + duracao);
        });
    } catch (err) {
        console.warn('Alerta sonoro indisponível:', err);
    }
}

const container = document.getElementById("cronometros-container");

function salvarCronometros() {
    const cronometros = [];
    container.querySelectorAll('.cronometro').forEach(c => {
        const estado = c._estadoCronometro || {};
        cronometros.push({
            id: c.dataset.id,
            tipo: c.dataset.tipo,
            nome: c.querySelector('input[type="text"]').value,
            tempo: c.querySelector('.cron-time').innerText,
            cor: c.querySelector('input[type="color"]').value,
            countdownInput: c.querySelector('input.cron-countdown')?.value || '',
            rodando: estado.rodando || false,
            inicioTimestamp: estado.inicioTimestamp || null,
            segundosSalvos: estado.segundosSalvos || 0,
            fimTimestamp: estado.fimTimestamp || null,
            segundosTotais: estado.segundosTotais || 0,
            segundosRestantes: estado.segundosRestantes || 0,
        });
    });
    try {
        localStorage.setItem(chaveUsuario('cronometros'), JSON.stringify(cronometros));
    } catch (erro) {
        console.error('Falha ao salvar cronômetros neste dispositivo:', erro);
        definirStatusNotas('Falha ao salvar cronômetros neste dispositivo.', 'erro');
    }
}

function carregarCronometros() {
    container.replaceChildren();
    const chaveCronometros = chaveUsuario('cronometros');
    let cronometros = lerArrayLocal(chaveCronometros);
    if (cronometros.length === 0) {
        const antigos = lerArrayLocal('cronometros');
        if (antigos.length > 0 && confirm('Foram encontrados cronômetros antigos neste dispositivo. Deseja importá-los para esta conta?')) {
            cronometros = antigos;
            try {
                localStorage.setItem(chaveCronometros, JSON.stringify(antigos));
            } catch (erro) {
                console.error('Falha ao importar cronômetros:', erro);
                definirStatusNotas('Não foi possível importar os cronômetros.', 'erro');
            }
        }
    }
    cronometros.forEach(c => c.tipo === 'normal' ? adicionarCronometroNormal(c) : adicionarCronometroRegressivo(c));
}

function limparCronometros() {
    if (container.querySelectorAll('.cronometro').length === 0) return;
    if (!confirm('Excluir todos os cronômetros?')) return;

    container.querySelectorAll('.cronometro').forEach(c => {
        c._pararCronometro?.();
        c.remove();
    });
    salvarCronometros();
}

function adicionarCronometroNormal(dados = null) {
    const div = document.createElement("div");
    div.classList.add("cronometro");
    div.dataset.tipo = 'normal';
    div.dataset.id = dados?.id || gerarId();

    const cor = dados?.cor || '#58a6ff';
    div.style.setProperty('--cron-color', cor);

    const nomeInput = document.createElement("input");
    nomeInput.type = "text";
    nomeInput.classList.add('cron-name');
    nomeInput.placeholder = "Nome do cronômetro";
    nomeInput.setAttribute('aria-label', 'Nome do cronômetro');
    if (dados) nomeInput.value = dados.nome;
    nomeInput.addEventListener('input', salvarCronometros);

    const tempo = document.createElement("div");
    tempo.classList.add("cron-time");
    tempo.innerText = dados ? dados.tempo : "00:00:00";
    tempo.title = "Clique para editar (pausado)";
    tempo.setAttribute('role', 'button');
    tempo.setAttribute('tabindex', '0');
    tempo.setAttribute('aria-label', 'Editar tempo do cronômetro');
    tempo.addEventListener('click', () => {
        if (intervalo) { return; }
        const novoValor = prompt("Edite o tempo (HH:MM:SS):", tempo.innerText);
        if (novoValor !== null) {
            const partes = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(novoValor.trim());
            const segundosNovos = partes
                ? Number(partes[1]) * 3600 + Number(partes[2]) * 60 + Number(partes[3])
                : NaN;
            if (!Number.isSafeInteger(segundosNovos)) {
                alert('Informe o tempo no formato HH:MM:SS. Minutos e segundos devem estar entre 00 e 59.');
                return;
            }
            segundosSalvos = segundosNovos;
            tempo.innerText = formatarTempo(segundosSalvos);
            div._estadoCronometro.segundosSalvos = segundosSalvos;
            salvarCronometros();
        }
    });
    tempo.addEventListener('keydown', (evento) => {
        if (evento.key === 'Enter' || evento.key === ' ') {
            evento.preventDefault();
            tempo.click();
        }
    });

    const controls = document.createElement("div");
    controls.classList.add("cron-controls");

    const btnStart = document.createElement("button");
    btnStart.className = 'btn'; btnStart.innerHTML = '▶';
    btnStart.title = "Iniciar";

    const btnStop = document.createElement("button");
    btnStop.className = 'btn'; btnStop.innerHTML = '⏸';
    btnStop.title = "Pausar";

    const btnReset = document.createElement("button");
    btnReset.className = 'btn'; btnReset.innerHTML = '⏹';
    btnReset.title = "Resetar";

    const btnDelete = document.createElement("button");
    btnDelete.className = 'btn btn-danger'; btnDelete.innerHTML = '✕';
    btnDelete.title = "Excluir";
    btnStart.setAttribute('aria-label', 'Iniciar cronômetro');
    btnStop.setAttribute('aria-label', 'Pausar cronômetro');
    btnReset.setAttribute('aria-label', 'Zerar cronômetro');
    btnDelete.setAttribute('aria-label', 'Excluir cronômetro');

    const colorDot = document.createElement('div');
    colorDot.classList.add('cron-color-dot');
    colorDot.style.background = cor;
    const colorPicker = document.createElement('input');
    colorPicker.type = 'color';
    colorPicker.value = cor;
    colorPicker.setAttribute('aria-label', 'Cor do cronômetro');
    colorDot.appendChild(colorPicker);

    const btnSubir = criarBotaoMovimento(div, '↑', 'Mover cronômetro para cima', container, salvarCronometros);
    const btnDescer = criarBotaoMovimento(div, '↓', 'Mover cronômetro para baixo', container, salvarCronometros);
    controls.append(btnStart, btnStop, btnReset, btnDelete, colorDot, btnSubir, btnDescer);
    div.append(nomeInput, tempo, controls);
    if (dados) container.appendChild(div); else container.prepend(div);

    let inicio = null, intervalo = null;
    let segundosSalvos = dados?.segundosSalvos ?? tempo.innerText.split(':').reduce((acc, t, i) => acc + parseInt(t) * [3600, 60, 1][i], 0);

    div._estadoCronometro = { rodando: false, inicioTimestamp: null, segundosSalvos };

    function atualizar() {
        const diff = Math.floor((Date.now() - inicio) / 1000) + segundosSalvos;
        tempo.innerText = formatarTempo(diff);
    }

    function iniciarCronometro() {
        if (!intervalo) {
            inicio = Date.now();
            intervalo = setInterval(atualizar, 500);
            div.classList.add('running');
            div._estadoCronometro = { rodando: true, inicioTimestamp: inicio, segundosSalvos };
            salvarCronometros();
        }
    }

    btnStart.addEventListener('click', iniciarCronometro);
    btnStop.addEventListener('click', () => {
        if (intervalo) {
            atualizar();
            segundosSalvos += Math.floor((Date.now() - inicio) / 1000);
            clearInterval(intervalo); intervalo = null;
            div.classList.remove('running');
            div._estadoCronometro = { rodando: false, inicioTimestamp: null, segundosSalvos };
            salvarCronometros();
        }
    });
    btnReset.addEventListener('click', () => {
        clearInterval(intervalo); intervalo = null; segundosSalvos = 0; tempo.innerText = "00:00:00";
        div.classList.remove('running');
        div._estadoCronometro = { rodando: false, inicioTimestamp: null, segundosSalvos: 0 };
        salvarCronometros();
    });
    btnDelete.addEventListener('click', () => {
        if (confirm("Excluir este cronômetro?")) { clearInterval(intervalo); div.remove(); salvarCronometros(); }
    });
    colorPicker.addEventListener('input', () => {
        const c = colorPicker.value;
        colorDot.style.background = c;
        div.style.setProperty('--cron-color', c);
    });
    colorPicker.addEventListener('change', salvarCronometros);

    if (dados?.rodando && dados?.inicioTimestamp) {
        segundosSalvos = dados.segundosSalvos || 0;
        inicio = dados.inicioTimestamp;
        intervalo = setInterval(atualizar, 500);
        div.classList.add('running');
        div._estadoCronometro = { rodando: true, inicioTimestamp: inicio, segundosSalvos };
        atualizar();
    }

    div._pararCronometro = () => {
        if (intervalo) { clearInterval(intervalo); intervalo = null; }
    };
}

function adicionarCronometroRegressivo(dados = null) {
    const div = document.createElement("div");
    div.classList.add("cronometro");
    div.dataset.tipo = 'regressivo';
    div.dataset.id = dados?.id || gerarId();

    const cor = dados?.cor || '#d29922';
    div.style.setProperty('--cron-color', cor);

    const nomeInput = document.createElement("input");
    nomeInput.type = "text";
    nomeInput.classList.add('cron-name');
    nomeInput.placeholder = "Cronômetro regressivo";
    nomeInput.setAttribute('aria-label', 'Nome do cronômetro regressivo');
    if (dados) nomeInput.value = dados.nome;
    nomeInput.addEventListener('input', salvarCronometros);

    const tempo = document.createElement("div");
    tempo.classList.add("cron-time");
    tempo.innerText = dados ? dados.tempo : "00:00:00";

    const progressoContainer = document.createElement("div");
    progressoContainer.classList.add("progresso-container");
    const progressoBarra = document.createElement("div");
    progressoBarra.classList.add("progresso-barra");
    progressoContainer.appendChild(progressoBarra);

    const countdownRow = document.createElement('div');
    countdownRow.classList.add('countdown-row');

    const countdownInput = document.createElement("input");
    countdownInput.type = "text";
    countdownInput.placeholder = "HH:MM:SS";
    countdownInput.classList.add('cron-countdown');
    if (dados) countdownInput.value = dados.countdownInput;

    const controls = document.createElement("div");
    controls.classList.add("cron-controls");

    const btnCountdown = document.createElement("button");
    btnCountdown.className = 'btn'; btnCountdown.innerHTML = '▶';

    const btnStop = document.createElement("button");
    btnStop.className = 'btn'; btnStop.innerHTML = '⏸';

    const btnReset = document.createElement("button");
    btnReset.className = 'btn'; btnReset.innerHTML = '⏹';

    const btnDelete = document.createElement("button");
    btnDelete.className = 'btn btn-danger'; btnDelete.innerHTML = '✕';
    btnCountdown.setAttribute('aria-label', 'Iniciar ou continuar cronômetro regressivo');
    btnStop.setAttribute('aria-label', 'Pausar cronômetro regressivo');
    btnReset.setAttribute('aria-label', 'Zerar cronômetro regressivo');
    btnDelete.setAttribute('aria-label', 'Excluir cronômetro regressivo');
    countdownInput.setAttribute('aria-label', 'Duração do cronômetro regressivo');

    const colorDot = document.createElement('div');
    colorDot.classList.add('cron-color-dot');
    colorDot.style.background = cor;
    const colorPicker = document.createElement('input');
    colorPicker.type = 'color';
    colorPicker.value = cor;
    colorPicker.setAttribute('aria-label', 'Cor do cronômetro regressivo');
    colorDot.appendChild(colorPicker);

    countdownRow.append(countdownInput);
    const btnSubir = criarBotaoMovimento(div, '↑', 'Mover cronômetro para cima', container, salvarCronometros);
    const btnDescer = criarBotaoMovimento(div, '↓', 'Mover cronômetro para baixo', container, salvarCronometros);
    controls.append(btnCountdown, btnStop, btnReset, btnDelete, colorDot, btnSubir, btnDescer);
    div.append(nomeInput, tempo, progressoContainer, countdownRow, controls);
    if (dados) container.appendChild(div); else container.prepend(div);

    let segundosTotais = dados?.segundosTotais || 0;
    let intervalo = null;
    let fim = dados?.fimTimestamp || null;
    let segundosRestantes = dados?.segundosRestantes
        ?? (dados?.rodando && fim ? Math.max(0, Math.ceil((fim - Date.now()) / 1000)) : segundosDoTempo(dados?.tempo));

    div._estadoCronometro = {
        rodando: false,
        fimTimestamp: null,
        segundosTotais,
        segundosRestantes,
    };

    function atualizarRegressiva() {
        const restanteMs = Math.max(0, fim - Date.now());
        const restSeg = Math.floor(restanteMs / 1000);
        segundosRestantes = restSeg;
        div._estadoCronometro = { rodando: true, fimTimestamp: fim, segundosTotais, segundosRestantes };
        tempo.innerText = formatarTempo(restSeg);
        if (segundosTotais > 0) {
            const pct = (restanteMs / (segundosTotais * 1000)) * 100;
            progressoBarra.style.width = pct + "%";
            progressoBarra.style.background = pct < 15 ? 'var(--danger)' : pct < 30 ? 'var(--warning)' : 'var(--success)';
        }
        if (restanteMs <= 0) {
            clearInterval(intervalo); intervalo = null; div.classList.remove('running');
            fim = null;
            segundosRestantes = 0;
            div._estadoCronometro = { rodando: false, fimTimestamp: null, segundosTotais, segundosRestantes };
            salvarCronometros();
            const nomeCronometro = nomeInput.value.trim() || "Cronômetro regressivo";
            setTimeout(() => {
                tocarAlertaCronometro();
                alert(`⏰ O tempo acabou para: ${nomeCronometro}!`);
            }, 10);
        }
    }

    countdownInput.addEventListener('input', (e) => {
        let v = e.target.value.replace(/\D/g, "");
        if (v.length > 4) v = v.replace(/^(\d{2})(\d{2})(\d{0,2}).*/, "$1:$2:$3");
        else if (v.length > 2) v = v.replace(/^(\d{2})(\d{0,2}).*/, "$1:$2");
        e.target.value = v;
        if (!intervalo) {
            segundosRestantes = 0;
            div._estadoCronometro = { rodando: false, fimTimestamp: null, segundosTotais, segundosRestantes };
        }
        salvarCronometros();
    });

    btnCountdown.addEventListener('click', () => {
        let segs = !intervalo && segundosRestantes > 0 ? segundosRestantes : segundosDaDuracao(countdownInput.value);
        if (segs > 0) {
            if (segundosRestantes === 0) segundosTotais = segs;
            segundosRestantes = segs;
            fim = Date.now() + segs * 1000;
            progressoContainer.style.display = "block";
            clearInterval(intervalo);
            intervalo = setInterval(atualizarRegressiva, 100);
            div.classList.add('running');
            div._estadoCronometro = { rodando: true, fimTimestamp: fim, segundosTotais, segundosRestantes };
            salvarCronometros();
        } else {
            alert('Informe uma duração maior que zero no formato HH:MM:SS, MM:SS ou segundos.');
        }
    });
    btnStop.addEventListener('click', () => {
        if (intervalo) {
            segundosRestantes = Math.max(0, Math.ceil((fim - Date.now()) / 1000));
            clearInterval(intervalo);
            intervalo = null;
        }
        fim = null;
        tempo.innerText = formatarTempo(segundosRestantes);
        div.classList.remove('running');
        div._estadoCronometro = { rodando: false, fimTimestamp: null, segundosTotais, segundosRestantes };
        salvarCronometros();
    });
    btnReset.addEventListener('click', () => {
        clearInterval(intervalo); intervalo = null; tempo.innerText = "00:00:00";
        progressoContainer.style.display = "none"; div.classList.remove('running');
        fim = null;
        segundosTotais = 0;
        segundosRestantes = 0;
        div._estadoCronometro = { rodando: false, fimTimestamp: null, segundosTotais, segundosRestantes };
        salvarCronometros();
    });
    btnDelete.addEventListener('click', () => {
        if (confirm("Excluir este cronômetro?")) { clearInterval(intervalo); div.remove(); salvarCronometros(); }
    });

    if (dados?.rodando && dados?.fimTimestamp && dados.fimTimestamp > Date.now()) {
        segundosTotais = dados.segundosTotais || 0;
        fim = dados.fimTimestamp;
        progressoContainer.style.display = "block";
        intervalo = setInterval(atualizarRegressiva, 100);
        div.classList.add('running');
        div._estadoCronometro = { rodando: true, fimTimestamp: fim, segundosTotais, segundosRestantes };
        atualizarRegressiva();
    } else if (segundosRestantes > 0 && !dados?.rodando) {
        tempo.innerText = formatarTempo(segundosRestantes);
        progressoContainer.style.display = "block";
        const percentual = segundosTotais > 0 ? (segundosRestantes / segundosTotais) * 100 : 0;
        progressoBarra.style.width = `${percentual}%`;
        div._estadoCronometro = { rodando: false, fimTimestamp: null, segundosTotais, segundosRestantes };
    } else if (dados?.rodando && dados?.fimTimestamp && dados.fimTimestamp <= Date.now()) {
        segundosRestantes = 0;
        tempo.innerText = '00:00:00';
        div._estadoCronometro = { rodando: false, fimTimestamp: null, segundosTotais, segundosRestantes };
        setTimeout(() => {
            salvarCronometros();
            tocarAlertaCronometro();
            alert(`⏰ O tempo acabou para: ${nomeInput.value.trim() || "Cronômetro regressivo"}!`);
        }, 10);
    }
    colorPicker.addEventListener('input', () => {
        colorDot.style.background = colorPicker.value;
        div.style.setProperty('--cron-color', colorPicker.value);
    });
    colorPicker.addEventListener('change', salvarCronometros);

    div._pararCronometro = () => {
        if (intervalo) { clearInterval(intervalo); intervalo = null; }
    };
}

/* ── EXPORTAR ── */
function exportarDados() {
    const cronometros = lerArrayLocal(chaveUsuario('cronometros'));
    const notas = lerArrayLocal(chaveUsuario('notas'));
    const dataAtual = new Date().toLocaleString();

    function tempoAtual(c) {
        if (c.tipo === 'normal' && c.rodando && c.inicioTimestamp) {
            return formatarTempo(Math.floor((Date.now() - c.inicioTimestamp) / 1000) + (c.segundosSalvos || 0));
        }
        if (c.tipo === 'regressivo' && c.rodando && c.fimTimestamp) {
            return formatarTempo(Math.ceil(Math.max(0, c.fimTimestamp - Date.now()) / 1000));
        }
        if (c.tipo === 'regressivo' && c.segundosRestantes > 0) {
            return formatarTempo(c.segundosRestantes);
        }
        return c.tempo || '00:00:00';
    }

    let txt = `BACKUP — WORKSPACE\nExportado em: ${dataAtual}\n${'='.repeat(40)}\n\n`;
    txt += `--- CRONÔMETROS ---\n`;
    if (!cronometros.length) { txt += `Nenhum cronômetro.\n`; }
    else { cronometros.forEach((c, i) => { txt += `${i+1}. [${c.tipo === 'normal' ? '↑' : '↓'}] ${c.nome || 'Sem nome'}: ${tempoAtual(c)}\n`; }); }

    txt += `\n--- ANOTAÇÕES ---\n`;
    if (!notas.length) { txt += `(Nenhuma nota)\n`; }
    else {
        notas.forEach((n, i) => {
            const conteudo = htmlParaTextoExport(n.texto) || '(vazio)';
            txt += `\n[${i+1}] ${n.titulo || 'Sem título'}\n${conteudo}\n${'-'.repeat(40)}\n`;
        });
    }
    txt += `\n${'='.repeat(40)}\n`;

    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `workspace_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.getElementById('btn-exportar').addEventListener('click', exportarDados);
document.getElementById('btn-limpar-cronometros').addEventListener('click', limparCronometros);

document.getElementById('btn-sair').addEventListener('click', async () => {
  try {
    const { error } = await sb.auth.signOut();
    if (error) throw error;
    window.location.href = 'login.html';
  } catch (erro) {
    console.error('Falha ao encerrar sessão:', erro);
    definirStatusNotas('Não foi possível encerrar a sessão. Tente novamente.', 'erro');
  }
});

window.addEventListener('load', async () => {
  const ok = await initUsuario();
  if (!ok) return;
  try {
    carregarCronometros();
    await carregarNotas();
  } catch (erro) {
    console.error('Falha ao inicializar o Workspace:', erro);
    definirStatusNotas('Não foi possível carregar todos os dados.', 'erro');
  } finally {
    document.querySelector('.workspace').removeAttribute('inert');
    document.querySelector('.topbar-right').removeAttribute('inert');
  }
});