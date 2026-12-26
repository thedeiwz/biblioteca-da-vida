/* ================= CAMADA DE API & CACHE LOCAL (PWA 3.0) ================= */
const STORAGE_CFG = 'bib_v3_config';
const STORAGE_CACHE = 'bib_v3_cache_dados';

function getConfig() {
  try { return JSON.parse(localStorage.getItem(STORAGE_CFG) || 'null'); } catch (e) { return null; }
}

async function apiGet(action, params) {
  const cfg = getConfig();
  if (!cfg || !cfg.url || !cfg.pin) throw new Error('API não configurada.');
  const qs = new URLSearchParams(Object.assign({ action: action, pin: cfg.pin }, params || {}));
  const resp = await fetch(cfg.url + '?' + qs.toString(), { redirect: 'follow' });
  const json = await resp.json();
  if (!json.ok) throw new Error(json.erro || 'Erro na API');
  return json.data;
}

async function apiPost(action, dados) {
  const cfg = getConfig();
  if (!cfg || !cfg.url || !cfg.pin) throw new Error('API não configurada.');
  const resp = await fetch(cfg.url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ pin: cfg.pin, action: action, dados: dados || {} })
  });
  const json = await resp.json();
  if (!json.ok) throw new Error(json.erro || 'Erro ao salvar');
  return json.data;
}

function setSyncStatus(tipo, texto) {
  const el = document.getElementById('syncBadge');
  el.className = 'sync-badge ' + (tipo || '');
  el.textContent = texto;
}

function abrirConfig() {
  const cfg = getConfig() || {};
  document.getElementById('cfgUrl').value = cfg.url || '';
  document.getElementById('cfgPin').value = cfg.pin || '';
  document.getElementById('cfgErro').textContent = '';
  document.getElementById('setupScreen').classList.add('open');
}

async function testarESalvarConfig() {
  const url = document.getElementById('cfgUrl').value.trim();
  const pin = document.getElementById('cfgPin').value.trim();
  const errEl = document.getElementById('cfgErro');
  const btn = document.getElementById('btnConectar');

  if (!url || !pin) { errEl.textContent = 'Preencha a URL da API e o PIN.'; return; }
  errEl.textContent = '';
  btn.disabled = true; btn.textContent = 'Testando conexão...';

  try {
    const qs = new URLSearchParams({ action: 'ping', pin: pin });
    const resp = await fetch(url + '?' + qs.toString(), { redirect: 'follow' });
    const json = await resp.json();
    if (!json.ok) throw new Error(json.erro || 'PIN incorreto.');

    localStorage.setItem(STORAGE_CFG, JSON.stringify({ url: url, pin: pin }));
    document.getElementById('setupScreen').classList.remove('open');
    showToast('✅ Conectado à Biblioteca da Vida!');
    carregarBiblioteca(false);
  } catch (e) {
    errEl.textContent = 'Falha ao conectar: ' + e.message;
  } finally {
    btn.disabled = false; btn.textContent = '🔗 Conectar Biblioteca';
  }
}

/* ================= ESTADO GLOBAL ================= */
let dadosGlobais = null;
let abasAnos = [];
let mapaAutores = {};
let modoAtual = 'ano', statusFiltro = 'todos', visualizacao = 'lombadas', subFiltro = '', termoBusca = '';
let livroAberto = null, formatoNovo = 'Físico', destinoNovo = 'leitura', notaConcAtual = '';
let anoMetaEditando = new Date().getFullYear();
let avEstado = { recomenda:'', releria:'', intEmocional:'', intIntelectual:'', ritmo:'', dificuldade:'', aindaPenso:'', queroConversar:'' };
let sorteadosSessao = [], livroSorteadoAtual = null, capaSorteadaAtual = '', livroIniciando = null, capaIniciando = '';
let statsAberto = false;
const graficosAtivos = {};
function getAnoAtual() { return new Date().getFullYear(); }

const PALETA_LOMBADAS = [
  { bg:'#7d3832', text:'#fdf6f0' }, { bg:'#2f4f4f', text:'#f4f7f5' }, { bg:'#3d5a45', text:'#f6f8f4' },
  { bg:'#2b3e57', text:'#f2f5fa' }, { bg:'#8c5338', text:'#fdf8f3' }, { bg:'#5d4766', text:'#faf5fc' },
  { bg:'#a3752c', text:'#fffdf7' }, { bg:'#47555e', text:'#f4f7f9' }, { bg:'#6e473b', text:'#fbf6f2' },
  { bg:'#2e616b', text:'#f2fafb' }, { bg:'#944a42', text:'#fff6f5' }, { bg:'#4e5b3c', text:'#f7f9f2' }
];

const GENTILICOS = {
  Q30:'Estadunidense', Q155:'Brasileiro', Q145:'Britânico', Q17:'Japonês', Q183:'Alemão', Q142:'Francês',
  Q159:'Russo', Q16:'Canadense', Q29:'Espanhol', Q38:'Italiano', Q148:'Chinês', Q45:'Português',
  Q414:'Argentino', Q27:'Irlandês', Q884:'Sul-coreano', Q739:'Colombiano', Q801:'Israelense', Q31:'Belga',
  Q55:'Neerlandês', Q34:'Sueco', Q20:'Norueguês', Q35:'Dinamarquês', Q33:'Finlandês', Q36:'Polonês',
  Q96:'Mexicano', Q298:'Chileno', Q77:'Uruguaio', Q419:'Peruano', Q408:'Australiano', Q668:'Indiano',
  Q39:'Suíço', Q40:'Austríaco', Q213:'Tcheco', Q28:'Húngaro', Q43:'Turco', Q212:'Ucraniano', Q41:'Grego',
  Q1033:'Nigeriano', Q241:'Cubano', Q15180:'Russo', Q21:'Britânico', Q22:'Britânico'
};

const METODOS_CAFE = [
  { nome: 'Prensa Francesa', frase: 'Tempo para absorver cada camada.', perfil: 'Lento, imersivo, rico em detalhes e camadas.' },
  { nome: 'Espresso', frase: 'Curto, intenso e direto ao ponto.', perfil: 'Curto, ágil e intenso (thrillers, novelas, livros de fôlego).' },
  { nome: 'Coado (V60)', frase: 'Leitura limpa, fluida e equilibrada.', perfil: 'Fluido, equilibrado e gostoso de ler (o "coringa" bem escrito).' },
  { nome: 'Cafeteira Italiana (Moka)', frase: 'Forte, clássico e de presença marcante.', perfil: 'Clássicos, obras encorpadas e cheias de personalidade.' },
  { nome: 'Cold Brew', frase: 'Extração lenta para saborear sem pressa.', perfil: 'Livros mais longos ou audiobooks para ir curtindo aos poucos.' },
  { nome: 'AeroPress', frase: 'Ágil, criativo e cheio de surpresas.', perfil: 'Livros inventivos, modernos, cheios de viradas ou fora da curva.' },
  { nome: 'Café Turco', frase: 'Espesso, profundo e impossível de esquecer.', perfil: 'Dificuldade alta, denso, filosófico ou não-ficção exigente.' },
  { nome: 'Pingado (Café com Leite)', frase: 'Leve, acolhedor e feito para relaxar.', perfil: 'Leituras leves, acolhedoras, divertidas ou para curar ressaca literária.' },
  { nome: 'Café Frio', frase: 'Prometia aquecer, mas perdeu o ponto.', perfil: 'Para livros reprovados que não engrenaram ou esfriaram no meio.' },
  { nome: 'Café Reaquecido', frase: 'Faltou frescor do começo ao fim.', perfil: 'Para livros reprovados, repetitivos ou cansativos.' }
];

const STORY_LAYOUT = {
  W: 1080, H: 1920, corTexto: '#4a3222', corTextoSuave: '#5c4230',
  capa: { cx: 356, cy: 618, w: 518, h: 786, rad: 28, anguloDeg: 8.8 },
  lote: { cx: 916, cy: 148, anguloDeg: 17.5, fontSize: 64 },
  graos: { startX: 730, y: 404, espacamento: 53, rx: 14, ry: 21 },
  seloTipo: { cx: 718, cy: 558, maxDim: 104 },
  textoTipo: { x: 800, y: 584, fontSize: 33 },
  metodoNome: { x: 674, y: 748, fontSize: 38, maxW: 355 },
  metodoFrase: { x: 674, y: 798, fontSize: 27, lineH: 35, maxW: 355 },
  notas: { x: 674, y: 1028, fontSize: 28, lineH: 37, maxW: 355 },
  citacao: { x: 138, y: 1212, anguloDeg: 8.8, fontSize: 30, lineH: 40, maxW: 515, assFontSize: 23 },
  seloBarista: { cx: 852, cy: 1308, maxDim: 236, anguloDeg: 11 }
};

window.onload = function() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  ['intEmocional', 'intIntelectual', 'dificuldade'].forEach(campo => {
    const box = document.getElementById('avScale-' + campo);
    for (let n = 1; n <= 10; n++) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'scale-btn'; btn.textContent = n;
      btn.setAttribute('data-val', n);
      btn.onclick = () => toggleAvScale(campo, n);
      box.appendChild(btn);
    }
  });

  document.getElementById('novoBuscaCampo').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); buscarLivroNovoWeb(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      ['modalAtlas','modalTimeline','modalBibVida','modalMeta','modalEditar','modalProgresso','modalStory','modalIniciar','modalSorteador','modalAvaliacao','modalConcluir','modalNovo','bookModal'].forEach(fecharModal);
    }
  });

  const cfg = getConfig();
  if (!cfg || !cfg.url || !cfg.pin) {
    document.getElementById('setupScreen').classList.add('open');
    return;
  }

  try {
    const cached = JSON.parse(localStorage.getItem(STORAGE_CACHE) || 'null');
    if (cached && cached.livros) {
      aplicarDadosNaTela(cached);
      setSyncStatus('syncing', '↻ Sincronizando...');
      carregarBiblioteca(true);
      return;
    }
  } catch (e) {}

  carregarBiblioteca(false);
};

async function carregarBiblioteca(silencioso) {
  setSyncStatus('syncing', '↻ Sincronizando...');
  if (!silencioso && !dadosGlobais) {
    document.getElementById('shelvesWrap').innerHTML = '<div class="skeleton-shelf"></div><div class="skeleton-shelf"></div>';
  }
  try {
    const res = await apiGet('dados');
    try { localStorage.setItem(STORAGE_CACHE, JSON.stringify(res)); } catch (e) {}
    aplicarDadosNaTela(res);
    setSyncStatus('ok', '✓ Atualizado');
  } catch (err) {
    setSyncStatus('', 'Offline');
    if (!dadosGlobais) {
      document.getElementById('shelvesWrap').innerHTML =
        '<div class="loading-screen"><div class="loading-title">Não foi possível conectar</div><div>' + err.message + '</div></div>';
    } else {
      showToast('⚠️ Usando cópia offline (' + err.message + ')');
    }
  }
}

function aplicarDadosNaTela(res) {
  dadosGlobais = res;
  prepararDadosLocais(res);
  renderStats(res.stats);
  renderAnelMeta();
  renderLendoAgora();
  atualizarTela();
  if (statsAberto) renderNerdStats();
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => { t.style.display = 'none'; }, 3400);
}

function hojeIso() {
  const h = new Date();
  return h.getFullYear() + '-' + String(h.getMonth()+1).padStart(2,'0') + '-' + String(h.getDate()).padStart(2,'0');
}
function brParaIso(txt) {
  const m = String(txt || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0');
  return /^\d{4}-\d{2}-\d{2}$/.test(String(txt||'')) ? String(txt) : '';
}
function normalizar(str) { return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function normalizarPrioridade(p) {
  const s = normalizar(p);
  if (s === 'alta') return 'alta';
  if (s === 'media') return 'media';
  return 'baixa';
}
function limparUrlCapaGoogle(url) {
  return String(url || '')
    .replace(/^http:\/\//i, 'https://')
    .replace(/&edge=curl/gi, '');
}
async function consultarGoogleBooks(query, maxResults, langPt) {
  try {
    let url = 'https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(query) + '&maxResults=' + (maxResults || 6) + '&printType=books';
    if (langPt) url += '&langRestrict=pt';
    const r = await fetch(url);
    if (!r.ok) return [];
    const j = await r.json();
    return (j.items || []).map(it => {
      const i = it.volumeInfo || {};
      const ano = i.publishedDate ? i.publishedDate.substring(0, 4) : '';
      const imgs = i.imageLinks || {};
      const capa = imgs.extraLarge || imgs.large || imgs.medium || imgs.thumbnail || imgs.smallThumbnail || '';
      return {
        titulo: i.title || '',
        autor: i.authors ? i.authors.join(', ') : '',
        editora: i.publisher || '',
        ano: /^\d{4}$/.test(ano) ? ano : '',
        paginas: i.pageCount || '',
        capa: limparUrlCapaGoogle(capa),
        fonte: 'Google Books'
      };
    }).filter(x => x.titulo);
  } catch (e) {
    return [];
  }
}
async function consultarOpenLibrary(query, limit, isIsbn) {
  try {
    const out = [];
    if (isIsbn) {
      const dig = String(query || '').replace(/[^0-9Xx]/g, '');
      try {
        const rIsbn = await fetch('https://openlibrary.org/isbn/' + encodeURIComponent(dig) + '.json');
        if (rIsbn.ok) {
          const d = await rIsbn.json();
          const anoM = String(d.publish_date || '').match(/\d{4}/);
          const capaId = Array.isArray(d.covers) && d.covers[0] ? d.covers[0] : '';
          if (d.title) {
            out.push({
              titulo: d.title || '',
              autor: '',
              editora: Array.isArray(d.publishers) ? d.publishers[0] : '',
              ano: anoM ? anoM[0] : '',
              paginas: d.number_of_pages || '',
              capa: capaId ? 'https://covers.openlibrary.org/b/id/' + capaId + '-L.jpg' : '',
              fonte: 'Open Library'
            });
          }
        }
      } catch (e) {}
    }

    const qs = isIsbn ? ('isbn=' + encodeURIComponent(query)) : ('q=' + encodeURIComponent(query));
    const r = await fetch('https://openlibrary.org/search.json?' + qs + '&limit=' + (limit || 6));
    if (r.ok) {
      const j = await r.json();
      (j.docs || []).forEach(d => {
        if (!d.title) return;
        out.push({
          titulo: d.title || '',
          autor: d.author_name ? d.author_name.join(', ') : '',
          editora: d.publisher ? d.publisher[0] : '',
          ano: d.first_publish_year ? String(d.first_publish_year) : '',
          paginas: d.number_of_pages_median || '',
          capa: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-L.jpg' : '',
          fonte: 'Open Library'
        });
      });
    }
    return out;
  } catch (e) {
    return [];
  }
}
async function consultarBrasilApiIsbn(dig) {
  try {
    const r = await fetch('https://brasilapi.com.br/api/isbn/v1/' + encodeURIComponent(dig));
    if (!r.ok) return [];
    const d = await r.json();
    if (!d || !d.title) return [];
    return [{
      titulo: d.title || '',
      autor: Array.isArray(d.authors) ? d.authors.join(', ') : '',
      editora: d.publisher || '',
      ano: d.year ? String(d.year) : '',
      paginas: d.page_count || '',
      capa: d.cover_url ? String(d.cover_url).replace(/^http:\/\//i, 'https://') : '',
      fonte: 'BrasilAPI'
    }];
  } catch (e) {
    return [];
  }
}
async function consultarAppleBooks(termo, isbn) {
  try {
    const itens = await apiGet('apple_books', { q: termo || '', isbn: isbn || '' });
    if (!Array.isArray(itens)) return [];
    return itens.map(it => Object.assign({}, it, { fonte: 'Apple Books' })).filter(x => x.titulo);
  } catch (e) {
    return [];
  }
}
function chaveMesclagemLivro(item) {
  const titBase = normalizar(String(item.titulo || '').split(/\s*[:\-—]\s*/)[0]).replace(/[^a-z0-9\s]/g, '').trim();
  const autBase = normalizar(String(item.autor || '').split(/,| e | & /i)[0]).replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/).pop() || '';
  return titBase + '|' + autBase;
}
function mesclarResultadosLivros(fontes, ehIsbn) {
  const pesoMeta = { 'BrasilAPI': 4, 'Google Books': 3, 'Open Library': 2, 'Apple Books': 1 };
  const pesoCapa = { 'Apple Books': 4, 'Google Books': 3, 'BrasilAPI': 2, 'Open Library': 1 };

  const todos = []
    .concat(fontes.brasilApi || [])
    .concat(fontes.google || [])
    .concat(fontes.apple || [])
    .concat(fontes.openLibrary || [])
    .filter(x => x && x.titulo);

  if (!todos.length) return [];

  if (ehIsbn) {
    const melhor = { titulo: '', autor: '', editora: '', ano: '', paginas: '', capa: '', fontes: [] };
    const porMeta = todos.slice().sort((a, b) => (pesoMeta[b.fonte] || 0) - (pesoMeta[a.fonte] || 0));
    const porCapa = todos.slice().sort((a, b) => (pesoCapa[b.fonte] || 0) - (pesoCapa[a.fonte] || 0));

    porMeta.forEach(it => {
      if (!melhor.titulo && it.titulo) melhor.titulo = it.titulo;
      if (!melhor.autor && it.autor) melhor.autor = it.autor;
      if (!melhor.editora && it.editora) melhor.editora = it.editora;
      if (!melhor.ano && it.ano) melhor.ano = it.ano;
      if (!melhor.paginas && it.paginas) melhor.paginas = it.paginas;
      if (it.fonte && !melhor.fontes.includes(it.fonte)) melhor.fontes.push(it.fonte);
    });
    for (let i = 0; i < porCapa.length; i++) {
      if (porCapa[i].capa) { melhor.capa = porCapa[i].capa; break; }
    }
    return melhor.titulo ? [melhor] : [];
  }

  const grupos = new Map();
  todos.forEach(it => {
    const chFull = chaveMesclagemLivro(it);
    const chTit = chFull.split('|')[0];
    let chaveUso = chFull;
    if (!grupos.has(chaveUso)) {
      for (const [k] of grupos.entries()) {
        if (k.split('|')[0] === chTit && (!k.split('|')[1] || !chFull.split('|')[1])) {
          chaveUso = k;
          break;
        }
      }
    }
    if (!grupos.has(chaveUso)) grupos.set(chaveUso, []);
    grupos.get(chaveUso).push(it);
  });

  const mesclados = [];
  grupos.forEach(arr => {
    const item = { titulo: '', autor: '', editora: '', ano: '', paginas: '', capa: '', fontes: [] };
    const porMeta = arr.slice().sort((a, b) => (pesoMeta[b.fonte] || 0) - (pesoMeta[a.fonte] || 0));
    const porCapa = arr.slice().sort((a, b) => (pesoCapa[b.fonte] || 0) - (pesoCapa[a.fonte] || 0));

    porMeta.forEach(it => {
      if (!item.titulo && it.titulo) item.titulo = it.titulo;
      if (!item.autor && it.autor) item.autor = it.autor;
      if (!item.editora && it.editora) item.editora = it.editora;
      if (!item.ano && it.ano) item.ano = it.ano;
      if (!item.paginas && it.paginas) item.paginas = it.paginas;
      if (it.fonte && !item.fontes.includes(it.fonte)) item.fontes.push(it.fonte);
    });
    for (let i = 0; i < porCapa.length; i++) {
      if (porCapa[i].capa) { item.capa = porCapa[i].capa; break; }
    }
    if (item.titulo) mesclados.push(item);
  });

  mesclados.sort((a, b) => {
    const score = x => (x.fontes.length * 3) + (x.capa ? 2 : 0) + (x.paginas ? 1 : 0) + (x.autor ? 1 : 0);
    return score(b) - score(a);
  });
  return mesclados.slice(0, 8);
}
function formatarNumero(n) { return Number(n || 0).toLocaleString('pt-BR'); }
function formatarTempoAudio(m) {
  if (!m) return '0h';
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60;
  return d > 0 ? d + 'd ' + h + 'h' : h + 'h ' + min + 'm';
}
function hashString(str) { let h = 0; for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h |= 0; } return Math.abs(h); }

function prepararDadosLocais(res) {
  const livros = res.livros || [];
  abasAnos = (res.abasLeitura || []).filter(a => /^\d{4}$/.test(a));
  mapaAutores = {};

  const anoAtual = getAnoAtual();
  const pillMetaAno = document.getElementById('pillMetaAno');
  if (pillMetaAno) pillMetaAno.textContent = anoAtual;
  const metaRingLbl = document.getElementById('metaRingLbl');
  if (metaRingLbl) metaRingLbl.textContent = 'Meta ' + anoAtual;
  const novoMetaAnoLbl = document.getElementById('novoMetaAnoLbl');
  if (novoMetaAnoLbl) novoMetaAnoLbl.textContent = anoAtual;

  livros.forEach(l => {
    if (l.autor && l.nacionalidade && l.nacionalidade !== '?') {
      const ch = l.autor.toLowerCase();
      if (!mapaAutores[ch]) mapaAutores[ch] = l.nacionalidade;
    }
    atualizarSearchLivro(l);
  });

  ['novoAnoAba', 'iniAnoAba'].forEach(id => {
    const sel = document.getElementById(id);
    sel.innerHTML = '';
    abasAnos.forEach(aba => { const opt = document.createElement('option'); opt.value = aba; opt.textContent = aba; sel.appendChild(opt); });
    if (abasAnos.includes(String(anoAtual))) sel.value = String(anoAtual);
  });
}

function atualizarSearchLivro(l) {
  const extras = [];
  if (l.status === 'lido') extras.push('lido concluido');
  if (l.status === 'lendo') extras.push('lendo andamento');
  if (l.status === 'pendente') extras.push('pendente fila ' + (l.prioridade || ''));
  if (l.bibVida) extras.push('bib vida biblioteca da vida favorito');
  if (l.metaAno) extras.push('meta meta_' + l.metaAno);
  if (l.nota >= 1 && l.nota <= 5) extras.push('nota_' + l.nota);
  if (l.formato === 'E-book') extras.push('ebook digital');
  if (l.formato === 'Audio') extras.push('audio audiobook audiolivro');
  if (l.formato === 'Físico') extras.push('fisico papel');

  const nAno = Number(l.anoPublicacao);
  l._decada = (!nAno || nAno < 1000) ? 'Sem ano' : (nAno < 1960 ? 'Antes de 1960' : Math.floor(nAno/10)*10 + 's');
  const c0 = normalizar(l.titulo).charAt(0).toUpperCase();
  l._letra = (c0 >= 'A' && c0 <= 'Z') ? c0 : '#';
  l._search = normalizar([l.titulo, l.autor, l.nacionalidade, l.aba, l.anoPublicacao, l._decada, l.formato, l.temaPrincipal, l.keywords, extras.join(' ')].join(' '));
}

function renderStats(s) {
  const pct = s.totalAcervo > 0 ? Math.round((s.totalLidos / s.totalAcervo) * 100) : 0;
  const linhaTempo = (s.anoMaisAntigo && s.anoMaisRecente) ? s.anoMaisAntigo + '–' + s.anoMaisRecente : '—';
  const qtdPaises = typeof contarPaisesReais === 'function' ? contarPaisesReais() : s.paisesUnicos;
  document.getElementById('brandSub').textContent = formatarNumero(s.totalAcervo) + ' volumes catalogados entre leituras concluídas, em andamento e fila de espera';

  const cards = [
    { num: formatarNumero(s.totalLidos), label: 'Livros lidos', detail: pct + '% do acervo' + (s.totalLendo ? ' • ' + s.totalLendo + ' lendo' : '') },
    { num: formatarNumero(s.totalPaginas), label: 'Páginas lidas', detail: 'em Físico & E-book' },
    { num: formatarTempoAudio(s.totalMinutosAudio), label: 'Tempo ouvido', detail: 'em Audiobooks' },
    {
      num: formatarNumero(s.autoresUnicos),
      label: 'Autores únicos',
      detail: (qtdPaises || s.paisesUnicos) + ' países',
      cue: '🌍 ›',
      title: 'Explorar autores por país no Globo 3D',
      onClick: () => abrirModalAtlas()
    },
    {
      num: linhaTempo,
      label: 'Linha do tempo',
      detail: 'publicação das obras',
      cue: '›',
      title: 'Explorar obras por ano de publicação',
      onClick: () => abrirModalTimeline()
    },
    {
      num: formatarNumero(s.totalBibVida),
      label: 'Bib. da Vida',
      detail: formatarNumero(s.totalPendentes) + ' na fila',
      cue: '🏆 ›',
      title: 'Ver os livros da Biblioteca da Vida',
      onClick: () => abrirModalBibVida()
    }
  ];
  const grid = document.getElementById('statsGrid');
  grid.innerHTML = '';
  cards.forEach(c => {
    const div = document.createElement('div');
    div.className = 'stat-item' + (c.onClick ? ' stat-clickable' : '');
    const cueHtml = c.cue ? '<span class="stat-click-cue">' + c.cue + '</span>' : '';
    div.innerHTML = '<div class="stat-num">' + c.num + '</div><div class="stat-label">' + c.label + cueHtml + '</div><div class="stat-detail">' + c.detail + '</div>';
    if (c.onClick) {
      div.setAttribute('role', 'button');
      div.tabIndex = 0;
      if (c.title) div.title = c.title;
      div.onclick = c.onClick;
      div.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onClick(); } };
    }
    grid.appendChild(div);
  });
}

/* ================= META DO ANO (ANEL CIRCULAR, VOLUMES & HISTÓRICO) ================= */
let anoMetaModalAtual = new Date().getFullYear();
let anoFiltroMetaAtual = new Date().getFullYear();

function anoConclusaoLivro(l) {
  if (!l || l.status !== 'lido') return null;
  const iso = brParaIso(l.termino);
  if (iso && iso.length >= 4) return Number(iso.substring(0, 4));
  return /^\d{4}$/.test(String(l.aba || '')) ? Number(l.aba) : null;
}

function getLivrosMetaDoAno(ano) {
  const alvo = Number(ano || getAnoAtual());
  const todos = (dadosGlobais && dadosGlobais.livros) ? dadosGlobais.livros : [];
  const daMeta = todos.filter(l => Number(l.metaAno) === alvo);

  const concluidos = [];
  const concluidosDepois = [];
  const lendo = [];
  const pendentes = [];

  let pagsTotal = 0, pagsLidas = 0, pagsSemInfo = 0;
  let minTotal = 0, minOuvidos = 0, audioSemInfo = 0;

  daMeta.forEach(l => {
    const isAudio = l.formato === 'Audio';
    const pag = Number(l.paginas) || 0;
    const durMin = isAudio ? parseMinutosCliente(l.horas) : 0;

    let concluidoNoPrazo = false;
    if (l.status === 'lido') {
      const anoFim = anoConclusaoLivro(l);
      if (!anoFim || anoFim <= alvo) {
        concluidos.push(l);
        concluidoNoPrazo = true;
      } else {
        concluidosDepois.push(l);
      }
    } else if (l.status === 'lendo') {
      lendo.push(l);
    } else {
      pendentes.push(l);
    }

    if (isAudio) {
      if (durMin > 0) {
        minTotal += durMin;
        if (concluidoNoPrazo) {
          minOuvidos += durMin;
        } else if (l.status === 'lendo') {
          const pInfo = calcularProgressoLivro(l);
          const ouv = pInfo.modo === 'audio' ? pInfo.valor : Math.round((pInfo.pct / 100) * durMin);
          minOuvidos += Math.min(durMin, Math.max(0, ouv));
        }
      } else {
        audioSemInfo++;
      }
    } else {
      if (pag > 0) {
        pagsTotal += pag;
        if (concluidoNoPrazo) {
          pagsLidas += pag;
        } else if (l.status === 'lendo') {
          const pInfo = calcularProgressoLivro(l);
          const lid = pInfo.modo === 'paginas' ? pInfo.valor : Math.round((pInfo.pct / 100) * pag);
          pagsLidas += Math.min(pag, Math.max(0, lid));
        }
      } else {
        pagsSemInfo++;
      }
    }
  });

  const total = daMeta.length;
  const pct = total > 0 ? Math.round((concluidos.length / total) * 100) : 0;
  const pagsFaltam = Math.max(0, pagsTotal - pagsLidas);
  const pagsPct = pagsTotal > 0 ? Math.round((pagsLidas / pagsTotal) * 100) : 0;
  const minFaltam = Math.max(0, minTotal - minOuvidos);
  const audioPct = minTotal > 0 ? Math.round((minOuvidos / minTotal) * 100) : 0;

  return {
    ano: alvo, total, concluidos, concluidosDepois, lendo, pendentes, pct,
    pagsTotal, pagsLidas, pagsFaltam, pagsPct, pagsSemInfo,
    minTotal, minOuvidos, minFaltam, audioPct, audioSemInfo
  };
}

function renderAnelMeta() {
  const info = getLivrosMetaDoAno(getAnoAtual());
  const circ = 2 * Math.PI * 18;
  const offset = info.total > 0 ? circ * (1 - (info.concluidos.length / info.total)) : circ;

  const btn = document.getElementById('metaRingBtn');
  const fill = document.getElementById('metaRingFill');
  const val = document.getElementById('metaRingVal');
  const lbl = document.getElementById('metaRingLbl');
  const pct = document.getElementById('metaRingPct');

  if (fill) {
    fill.style.strokeDasharray = circ.toFixed(2);
    fill.style.strokeDashoffset = Math.max(0, offset).toFixed(2);
  }
  if (val) val.textContent = info.concluidos.length + '/' + info.total;
  if (lbl) lbl.textContent = 'Meta ' + info.ano;
  if (pct) pct.textContent = info.total > 0 ? (info.pct + '%') : 'Definir';
  if (btn) {
    btn.classList.toggle('is-complete', info.total > 0 && info.concluidos.length >= info.total);
    btn.title = 'Meta de ' + info.ano + ': ' + info.concluidos.length + ' de ' + info.total + ' concluídos (' + info.pct + '%)';
  }
}

function abrirModalMeta(anoAlvo) {
  if (!dadosGlobais) return;
  const anoAtual = getAnoAtual();
  const alvo = Number(anoAlvo || anoAtual);
  const historico = alvo < anoAtual;
  anoMetaModalAtual = alvo;

  const info = getLivrosMetaDoAno(alvo);
  document.getElementById('metaModalTitle').textContent = (historico ? '📜 Histórico da Meta ' : '🎯 Meta de Leitura ') + info.ano;
  document.getElementById('metaModalSub').textContent = historico
    ? ('Registro histórico da sua meta de ' + info.ano + ' (livros concluídos só depois de ' + info.ano + ' aparecem separados).')
    : ('Livros marcados para a sua meta de ' + info.ano + ' (toque em qualquer livro para abrir a ficha).');
  document.getElementById('metaModalBig').textContent = info.concluidos.length + ' / ' + info.total;
  document.getElementById('metaModalPct').textContent = info.pct + '%';
  document.getElementById('metaModalBar').style.width = info.pct + '%';

  const partesDesc = [];
  if (info.total > 0) {
    partesDesc.push('✅ ' + info.concluidos.length + ' em ' + info.ano);
    if (info.concluidosDepois.length) partesDesc.push('⏱️ ' + info.concluidosDepois.length + ' após ' + info.ano);
    if (info.lendo.length) partesDesc.push('📖 ' + info.lendo.length + ' lendo');
    if (info.pendentes.length) partesDesc.push('⏳ ' + info.pendentes.length + (historico ? ' em aberto' : ' pendente(s)'));
  }
  document.getElementById('metaModalDesc').textContent = info.total > 0
    ? partesDesc.join(' • ')
    : ('Nenhum livro marcado na meta de ' + info.ano + ' ainda.');

  document.getElementById('btnMetaFiltrar').style.display = info.total > 0 ? 'inline-flex' : 'none';
  const btnAdd = document.getElementById('btnMetaAdicionar');
  if (btnAdd) btnAdd.style.display = historico ? 'none' : 'inline-flex';

  const volGrid = document.getElementById('metaVolGrid');
  if (volGrid) {
    if (info.total > 0) {
      volGrid.style.display = 'grid';
      document.getElementById('metaPagsPct').textContent = info.pagsTotal > 0 ? (info.pagsPct + '%') : '—';
      document.getElementById('metaPagsVal').textContent = info.pagsTotal > 0
        ? (formatarNumero(info.pagsLidas) + ' / ' + formatarNumero(info.pagsTotal))
        : '—';
      document.getElementById('metaPagsBar').style.width = info.pagsPct + '%';
      let subP = 'Sem livros de texto';
      if (info.pagsTotal > 0) {
        subP = info.pagsFaltam === 0 ? '✓ Tudo lido!' : ('Faltam ' + formatarNumero(info.pagsFaltam) + ' págs');
        if (info.pagsSemInfo > 0) subP += ' • +' + info.pagsSemInfo + ' s/ págs';
      } else if (info.pagsSemInfo > 0) {
        subP = info.pagsSemInfo + ' livro(s) sem nº de págs';
      }
      document.getElementById('metaPagsSub').textContent = subP;

      document.getElementById('metaAudioPct').textContent = info.minTotal > 0 ? (info.audioPct + '%') : '—';
      document.getElementById('metaAudioVal').textContent = info.minTotal > 0
        ? (formatarTempoAudio(info.minOuvidos) + ' / ' + formatarTempoAudio(info.minTotal))
        : '—';
      document.getElementById('metaAudioBar').style.width = info.audioPct + '%';
      let subA = 'Sem áudio na meta';
      if (info.minTotal > 0) {
        subA = info.minFaltam === 0 ? '✓ Tudo ouvido!' : ('Faltam ' + formatarTempoAudio(info.minFaltam));
        if (info.audioSemInfo > 0) subA += ' • +' + info.audioSemInfo + ' s/ duração';
      } else if (info.audioSemInfo > 0) {
        subA = info.audioSemInfo + ' áudio(s) sem duração';
      }
      document.getElementById('metaAudioSub').textContent = subA;
    } else {
      volGrid.style.display = 'none';
    }
  }

  const body = document.getElementById('metaModalBody');
  body.innerHTML = '';

  if (!info.total) {
    body.innerHTML = '<div class="meta-empty">Você ainda não adicionou livros à Meta de ' + info.ano + '.<br>Cadastre um livro novo ou toque em <strong>🎯 + Meta ' + info.ano + '</strong> na ficha de qualquer livro da sua estante!</div>';
    abrirModal('modalMeta');
    return;
  }

  const pesoPrio = p => { const s = normalizarPrioridade(p); return s === 'alta' ? 0 : (s === 'media' ? 1 : 2); };
  const grupos = [
    { titulo: '📖 Lendo agora (' + info.lendo.length + ')', lista: info.lendo, tipo: 'lendo' },
    { titulo: (historico ? '⏳ Em aberto (' : '⏳ Pendentes da meta (') + info.pendentes.length + ')', lista: info.pendentes.slice().sort((a, b) => pesoPrio(a.prioridade) - pesoPrio(b.prioridade)), tipo: 'pendente' },
    { titulo: '⏱️ Concluídos após ' + info.ano + ' (' + info.concluidosDepois.length + ')', lista: info.concluidosDepois.slice().sort((a, b) => (brParaIso(b.termino) || '').localeCompare(brParaIso(a.termino) || '')), tipo: 'depois' },
    { titulo: '✅ Concluídos em ' + info.ano + ' (' + info.concluidos.length + ')', lista: info.concluidos.slice().sort((a, b) => (brParaIso(b.termino) || '').localeCompare(brParaIso(a.termino) || '')), tipo: 'lido' }
  ];

  grupos.forEach(g => {
    if (!g.lista.length) return;
    const sec = document.createElement('div');
    sec.className = 'meta-group';
    const h = document.createElement('div');
    h.className = 'meta-group-title';
    h.textContent = g.titulo;
    sec.appendChild(h);

    const listEl = document.createElement('div');
    listEl.className = 'meta-book-list';
    g.lista.forEach(l => {
      const row = document.createElement('div');
      row.className = 'meta-book-item';
      row.onclick = () => { fecharModal('modalMeta'); abrirModalLivro(l); };

      const left = document.createElement('div');
      left.style.minWidth = '0';
      const tit = document.createElement('div');
      tit.className = 'meta-book-title';
      tit.textContent = (l.bibVida ? '🏆 ' : '') + l.titulo;
      const sub = document.createElement('div');
      sub.className = 'meta-book-meta';
      const partes = [l.autor];
      if ((g.tipo === 'lido' || g.tipo === 'depois') && l.termino) partes.push('Concluído em ' + l.termino);
      if (g.tipo === 'pendente') partes.push('Prioridade ' + (l.prioridade || 'Média'));
      if (l.formato) partes.push(l.formato);
      if (l.formato !== 'Audio' && l.paginas) partes.push(l.paginas + 'p');
      if (l.formato === 'Audio' && l.horas) partes.push(l.horas);
      sub.textContent = partes.filter(Boolean).join(' • ');
      left.appendChild(tit);
      left.appendChild(sub);
      row.appendChild(left);

      const right = document.createElement('span');
      if (g.tipo === 'depois') {
        const anoFim = anoConclusaoLivro(l);
        right.className = 'tag tag-meta-late';
        right.textContent = anoFim ? ('Em ' + anoFim) : 'Depois';
      } else if (g.tipo === 'lido' && l.nota >= 1 && l.nota <= 5) {
        right.className = 'cat-stars';
        right.textContent = '★'.repeat(l.nota);
      } else if (g.tipo === 'lendo') {
        const pInfo = calcularProgressoLivro(l);
        right.className = 'tag tag-lendo';
        right.textContent = pInfo.pct + '%';
      } else if (g.tipo === 'pendente') {
        right.className = 'tag tag-pend';
        right.textContent = l.prioridade || 'Média';
      } else {
        right.className = 'tag';
        right.textContent = '✓';
      }
      row.appendChild(right);
      listEl.appendChild(row);
    });
    sec.appendChild(listEl);
    body.appendChild(sec);
  });

  abrirModal('modalMeta');
}

function filtrarEstantePelaMeta() {
  anoFiltroMetaAtual = anoMetaModalAtual || getAnoAtual();
  fecharModal('modalMeta');
  toggleNerdStats(false);
  statusFiltro = 'meta';
  const pillMetaAno = document.getElementById('pillMetaAno');
  if (pillMetaAno) pillMetaAno.textContent = anoFiltroMetaAtual;
  document.querySelectorAll('.pill[data-status]').forEach(b => b.classList.toggle('active', b.getAttribute('data-status') === 'meta'));
  atualizarTela();
}

function adicionarNovoDaMeta() {
  fecharModal('modalMeta');
  abrirModalNovo('pendente');
}

function atualizarMetaBoxVisual(prefixo) {
  const chk = document.getElementById(prefixo + 'MetaCheck');
  const box = document.getElementById(prefixo + 'MetaBox');
  if (chk && box) box.classList.toggle('checked', chk.checked);
}

/* ================= NAVEGAÇÃO & BUSCA ================= */
function irParaEstante() {
  toggleNerdStats(false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function aoDigitarBusca() {
  termoBusca = document.getElementById('superBusca').value;
  document.getElementById('btnLimparBusca').classList.toggle('visible', termoBusca.trim().length > 0);
  atualizarTela();
}
function limparBusca() {
  document.getElementById('superBusca').value = ''; termoBusca = '';
  document.getElementById('btnLimparBusca').classList.remove('visible');
  atualizarTela();
}
function setVisualizacao(v) {
  visualizacao = v;
  document.getElementById('vBtn-lombadas').classList.toggle('active', v === 'lombadas');
  document.getElementById('vBtn-catalogo').classList.toggle('active', v === 'catalogo');
  atualizarTela();
}
function setModo(m) {
  modoAtual = m; subFiltro = '';
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-modo') === m));
  atualizarTela();
}
function setStatusFiltro(st) {
  statusFiltro = st;
  if (st === 'meta') {
    anoFiltroMetaAtual = getAnoAtual();
    const pillMetaAno = document.getElementById('pillMetaAno');
    if (pillMetaAno) pillMetaAno.textContent = anoFiltroMetaAtual;
  }
  document.querySelectorAll('.pill[data-status]').forEach(b => b.classList.toggle('active', b.getAttribute('data-status') === st));
  atualizarTela();
}
function setSubFiltro(v) { subFiltro = (subFiltro === v) ? '' : v; atualizarTela(); }

function getLivrosBaseFiltrados() {
  if (!dadosGlobais) return [];
  const anoMetaFiltro = anoFiltroMetaAtual || getAnoAtual();
  const queryPrep = normalizar(termoBusca).replace(/\b([1-5])\s*(estrelas?|★|\*)\b/g, 'nota_$1');
  const tokens = queryPrep ? queryPrep.split(/\s+/).filter(Boolean) : [];
  return (dadosGlobais.livros || []).filter(l => {
    if (statusFiltro === 'lido' && l.status !== 'lido') return false;
    if (statusFiltro === 'lendo' && l.status !== 'lendo') return false;
    if (statusFiltro === 'pendente' && l.status !== 'pendente') return false;
    if (statusFiltro === 'bibvida' && !l.bibVida) return false;
    if (statusFiltro === 'meta' && Number(l.metaAno) !== anoMetaFiltro) return false;
    for (let i = 0; i < tokens.length; i++) if (!l._search.includes(tokens[i])) return false;
    return true;
  });
}

function atualizarTela() {
  if (!dadosGlobais) return;
  const base = getLivrosBaseFiltrados();
  const indexBar = document.getElementById('indexBar');
  indexBar.innerHTML = ''; indexBar.classList.remove('open');
  let secoes = [], totalExibido = 0;

  if (modoAtual === 'ano') {
    const lendo = base.filter(l => l.status === 'lendo');
    if (lendo.length) secoes.push({ titulo: '📖 Lendo Agora', livros: lendo });
    (dadosGlobais.abasLeitura || []).forEach(aba => {
      const arr = base.filter(l => l.aba === aba && l.status === 'lido');
      if (arr.length) {
        const anoMetaSec = (/^\d{4}$/.test(aba) && Number(aba) >= 2026) ? Number(aba) : null;
        secoes.push({ titulo: aba, livros: arr, anoMeta: anoMetaSec });
      }
    });
    const pends = base.filter(l => l.status === 'pendente');
    if (pends.length) {
      if (statusFiltro === 'pendente') {
        const alta = pends.filter(l => normalizarPrioridade(l.prioridade) === 'alta');
        const media = pends.filter(l => normalizarPrioridade(l.prioridade) === 'media');
        const baixa = pends.filter(l => normalizarPrioridade(l.prioridade) === 'baixa');
        if (alta.length) secoes.push({ titulo: '🔥 Pendentes — Alta', livros: alta });
        if (media.length) secoes.push({ titulo: '⏳ Pendentes — Média', livros: media });
        if (baixa.length) secoes.push({ titulo: '🌿 Pendentes — Baixa', livros: baixa });
      } else secoes.push({ titulo: '⏳ Fila de Pendentes', livros: pends });
    }
    totalExibido = base.length;
  } else if (modoAtual === 'az') {
    const letras = ['#','A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z'];
    const mapa = {};
    base.forEach(l => (mapa[l._letra] = mapa[l._letra] || []).push(l));
    indexBar.classList.add('open');
    adicionarChipIndice(indexBar, 'Todas', base.length, '', subFiltro === '');
    letras.forEach(lt => { const q = mapa[lt] ? mapa[lt].length : 0; adicionarChipIndice(indexBar, lt, q, lt, subFiltro === lt, q === 0); });
    (subFiltro ? [subFiltro] : letras.filter(lt => mapa[lt] && mapa[lt].length)).forEach(lt => {
      const arr = (mapa[lt] || []).slice().sort((a,b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
      if (arr.length) { secoes.push({ titulo: 'Letra ' + lt, livros: arr }); totalExibido += arr.length; }
    });
  } else if (modoAtual === 'paises') {
    const mapa = {};
    base.forEach(l => { const n = (l.nacionalidade && l.nacionalidade !== '?') ? l.nacionalidade : 'Não informada'; (mapa[n] = mapa[n] || []).push(l); });
    const rank = Object.keys(mapa).sort((a,b) => a === 'Não informada' ? 1 : b === 'Não informada' ? -1 : mapa[b].length - mapa[a].length);
    indexBar.classList.add('open');
    adicionarChipIndice(indexBar, 'Todos', base.length, '', subFiltro === '');
    rank.forEach(n => adicionarChipIndice(indexBar, n, mapa[n].length, n, subFiltro === n));
    (subFiltro ? [subFiltro] : rank.slice(0,15)).forEach(n => {
      if (mapa[n]) { secoes.push({ titulo: '🌍 ' + n, livros: mapa[n] }); totalExibido += mapa[n].length; }
    });
  } else if (modoAtual === 'decadas') {
    const ordem = ['2020s','2010s','2000s','1990s','1980s','1970s','1960s','Antes de 1960','Sem ano'];
    const mapa = {};
    base.forEach(l => (mapa[l._decada] = mapa[l._decada] || []).push(l));
    const pres = ordem.filter(d => mapa[d] && mapa[d].length);
    indexBar.classList.add('open');
    adicionarChipIndice(indexBar, 'Todas', base.length, '', subFiltro === '');
    pres.forEach(d => adicionarChipIndice(indexBar, d, mapa[d].length, d, subFiltro === d));
    (subFiltro ? [subFiltro] : pres).forEach(d => {
      const arr = (mapa[d] || []).slice().sort((a,b) => (b.anoPublicacao||0) - (a.anoPublicacao||0));
      if (arr.length) { secoes.push({ titulo: '🕰️ ' + d, livros: arr }); totalExibido += arr.length; }
    });
  } else if (modoAtual === 'autores') {
    const mapa = {};
    base.forEach(l => { const a = (l.autor && l.autor !== '?') ? l.autor : 'Sem autor'; (mapa[a] = mapa[a] || []).push(l); });
    const rank = Object.keys(mapa).sort((a,b) => mapa[b].length !== mapa[a].length ? mapa[b].length - mapa[a].length : a.localeCompare(b, 'pt-BR'));
    indexBar.classList.add('open');
    adicionarChipIndice(indexBar, 'Mais lidos (2+)', base.length, '', subFiltro === '');
    rank.slice(0,35).forEach(a => adicionarChipIndice(indexBar, a, mapa[a].length, a, subFiltro === a));
    const rec = rank.filter(a => mapa[a].length >= 2);
    const mostrar = subFiltro ? [subFiltro] : ((termoBusca.trim() || !rec.length) ? rank.slice(0,20) : rec.slice(0,20));
    mostrar.forEach(a => { if (mapa[a]) { secoes.push({ titulo: '✍️ ' + a, livros: mapa[a] }); totalExibido += mapa[a].length; } });
  } else if (modoAtual === 'formatos') {
    const fmts = ['Físico', 'E-book', 'Audio'];
    const mapa = {};
    base.forEach(l => { const f = l.formato || 'Físico'; (mapa[f] = mapa[f] || []).push(l); });
    const chaves = fmts.concat(Object.keys(mapa).filter(k => !fmts.includes(k))).filter(k => mapa[k] && mapa[k].length);
    indexBar.classList.add('open');
    adicionarChipIndice(indexBar, 'Todos', base.length, '', subFiltro === '');
    chaves.forEach(f => adicionarChipIndice(indexBar, f, mapa[f].length, f, subFiltro === f));
    const ic = { 'Físico':'📕', 'E-book':'📱', 'Audio':'🎧' };
    (subFiltro ? [subFiltro] : chaves).forEach(f => { if (mapa[f]) { secoes.push({ titulo: (ic[f]||'📚') + ' ' + f, livros: mapa[f] }); totalExibido += mapa[f].length; } });
  }

  document.getElementById('resultsMeta').innerHTML = subFiltro
    ? 'Exibindo <strong>' + formatarNumero(totalExibido) + '</strong> em <strong>' + escapeHtml(subFiltro) + '</strong>'
    : '<strong>' + formatarNumero(base.length) + '</strong> livro(s)';
  renderSecoes(secoes);
}

function adicionarChipIndice(container, label, count, val, active, disabled) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'idx-chip' + (active ? ' active' : '') + (disabled ? ' disabled' : '');
  btn.onclick = () => { if (val === '') { subFiltro = ''; atualizarTela(); } else setSubFiltro(val); };
  btn.innerHTML = '<span></span>' + (count > 0 || val === '' ? '<span class="idx-count">' + count + '</span>' : '');
  btn.firstChild.textContent = label;
  container.appendChild(btn);
}

function calcularEstiloLombada(l) {
  const h = hashString(l.titulo + '|' + l.autor);
  const cor = PALETA_LOMBADAS[h % PALETA_LOMBADAS.length];
  let largura = l.paginas ? Math.round(26 + Math.min(l.paginas, 800) * 0.04) : (l.formato === 'Audio' ? 32 : 34);
  return { cor, largura: Math.max(28, Math.min(58, largura)), altura: 162 + (h % 43) };
}

function renderSecoes(secoes) {
  const wrap = document.getElementById('shelvesWrap');
  const anoAtual = getAnoAtual();
  wrap.innerHTML = '';
  if (!secoes.length || secoes.every(s => !s.livros.length)) {
    wrap.innerHTML = '<div class="loading-screen"><div class="loading-title">Nenhum livro encontrado</div><div>Tente limpar a busca ou trocar o filtro acima.</div></div>';
    return;
  }

  secoes.forEach((sec, idx) => {
    const sectionEl = document.createElement('section');
    sectionEl.className = 'shelf-section';
    const trackId = 'track-' + idx;

    const headerDiv = document.createElement('div');
    headerDiv.className = 'shelf-header';
    headerDiv.innerHTML = '<div class="shelf-title"><span></span><span class="shelf-count">' + sec.livros.length + (sec.livros.length === 1 ? ' livro' : ' livros') + '</span></div>';
    headerDiv.querySelector('.shelf-title span').textContent = sec.titulo;

    if (sec.anoMeta) {
      const mInfo = getLivrosMetaDoAno(sec.anoMeta);
      if (mInfo.total > 0) {
        const metaPill = document.createElement('button');
        metaPill.type = 'button';
        metaPill.className = 'shelf-meta-pill' + (mInfo.concluidos.length >= mInfo.total ? ' is-complete' : '');
        metaPill.textContent = '🎯 Meta ' + sec.anoMeta + ': ' + mInfo.concluidos.length + '/' + mInfo.total + ' (' + mInfo.pct + '%)';
        metaPill.title = 'Ver resumo da Meta de ' + sec.anoMeta;
        metaPill.onclick = () => abrirModalMeta(sec.anoMeta);
        headerDiv.querySelector('.shelf-title').appendChild(metaPill);
      }
    }

    if (visualizacao === 'lombadas') {
      const arrows = document.createElement('div');
      arrows.className = 'shelf-arrows';
      arrows.innerHTML = '<button type="button" class="arrow-btn" onclick="rolarPrateleira(\'' + trackId + '\',-420)">‹</button><button type="button" class="arrow-btn" onclick="rolarPrateleira(\'' + trackId + '\',420)">›</button>';
      headerDiv.appendChild(arrows);
    }
    sectionEl.appendChild(headerDiv);

    if (visualizacao === 'lombadas') {
      const sc = document.createElement('div'); sc.className = 'shelf-case';
      const track = document.createElement('div'); track.className = 'books-track'; track.id = trackId;

      sec.livros.forEach(l => {
        const st = calcularEstiloLombada(l);
        const naMeta = Number(l.metaAno) === anoAtual;
        const spine = document.createElement('div');
        spine.className = 'spine' + (l.status === 'pendente' ? ' is-pending' : '');
        spine.style.cssText = 'width:' + st.largura + 'px;height:' + st.altura + 'px;background-color:' + st.cor.bg + ';color:' + st.cor.text;
        spine.title = l.titulo + (l.autor ? ' — ' + l.autor : '') + (naMeta ? ' • Meta ' + anoAtual : '');
        spine.onclick = () => abrirModalLivro(l);

        const topMark = l.bibVida ? '<span style="color:#facc15;">★</span>' : (naMeta ? '🎯' : (l.formato === 'Audio' ? '🎧' : ''));
        const dotClass = l.status === 'lendo' ? 'dot-lendo' : (l.status === 'pendente' ? 'dot-pendente' : 'dot-lido');
        spine.innerHTML = '<div class="spine-top-mark">' + topMark + '</div><div class="spine-text"></div><div class="spine-bottom-mark ' + dotClass + '"></div>';
        spine.querySelector('.spine-text').textContent = l.titulo;
        track.appendChild(spine);
      });

      const plank = document.createElement('div'); plank.className = 'wood-plank';
      sc.appendChild(track); sc.appendChild(plank);
      sectionEl.appendChild(sc);
    } else {
      const grid = document.createElement('div'); grid.className = 'catalog-grid';
      sec.livros.forEach(l => {
        const st = calcularEstiloLombada(l);
        const naMeta = Number(l.metaAno) === anoAtual;
        const card = document.createElement('div');
        card.className = 'cat-card'; card.style.borderLeftColor = st.cor.bg;
        card.onclick = () => abrirModalLivro(l);

        const ext = l.formato === 'Audio' ? (l.horas || 'Audio') : (l.paginas ? l.paginas + 'p' : l.formato);
        let stHtml = '';
        if (l.status === 'pendente') stHtml = '<span class="cat-stars" style="color:#766c63;">⏳ ' + escapeHtml(l.prioridade || 'Média') + '</span>';
        else if (l.status === 'lendo') stHtml = '<span class="cat-stars" style="color:#1e40af;">📖 Lendo</span>';
        else if (l.nota >= 1 && l.nota <= 5) stHtml = '<span class="cat-stars">' + '★'.repeat(l.nota) + '</span>';

        card.innerHTML = '<div><div class="cat-title"></div><div class="cat-author"></div></div><div class="cat-footer"><span></span>' + stHtml + '</div>';
        card.querySelector('.cat-title').textContent = (l.bibVida ? '🏆 ' : '') + (naMeta ? '🎯 ' : '') + l.titulo;
        card.querySelector('.cat-author').textContent = [l.autor, l.nacionalidade].filter(Boolean).join(' • ') || 'Sem autor';
        card.querySelector('.cat-footer span').textContent = [l.aba, ext, l.anoPublicacao].filter(Boolean).join(' • ');
        grid.appendChild(card);
      });
      sectionEl.appendChild(grid);
    }
    wrap.appendChild(sectionEl);
  });
}
function rolarPrateleira(id, d) { const el = document.getElementById(id); if (el) el.scrollBy({ left: d, behavior: 'smooth' }); }

/* ================= FICHA DO LIVRO ================= */
function renderBadgesFicha(l) {
  const badges = [];
  if (l.bibVida) badges.push('<span class="tag tag-bib">🏆 Biblioteca da Vida</span>');
  if (l.metaAno) {
    const anoFim = anoConclusaoLivro(l);
    if (anoFim && anoFim > Number(l.metaAno)) {
      badges.push('<span class="tag tag-meta-late">🎯 Meta ' + escapeHtml(l.metaAno) + ' • concluído em ' + escapeHtml(anoFim) + '</span>');
    } else {
      badges.push('<span class="tag tag-meta">🎯 Meta ' + escapeHtml(l.metaAno) + '</span>');
    }
  }
  if (l.status === 'lendo') badges.push('<span class="tag tag-lendo">📖 Lendo agora</span>');
  if (l.status === 'pendente') badges.push('<span class="tag tag-pend">⏳ Pendente • ' + escapeHtml(l.prioridade || 'Média') + '</span>');
  if (l.formato) badges.push('<span class="tag">' + escapeHtml(l.formato) + '</span>');
  if (l.anoPublicacao) badges.push('<span class="tag">Ano ' + escapeHtml(l.anoPublicacao) + '</span>');
  const qtdCits = getCitacoesDoLivro(l).length;
  if (qtdCits > 0) badges.push('<span class="tag">💬 ' + qtdCits + (qtdCits === 1 ? ' citação' : ' citações') + '</span>');
  document.getElementById('mBadges').innerHTML = badges.join('');
}

function atualizarBotaoMetaFicha(l) {
  const btn = document.getElementById('btnToggleMeta');
  if (!btn || !l) return;
  const anoAtual = getAnoAtual();
  const naMeta = Number(l.metaAno) === anoAtual;
  btn.classList.toggle('active', naMeta);
  btn.textContent = naMeta ? ('🎯 Na Meta ' + anoAtual) : ('🎯 + Meta ' + anoAtual);
}

async function toggleMetaLivro() {
  if (!livroAberto) return;
  const l = livroAberto;
  const anoAtual = getAnoAtual();
  const anterior = l.metaAno || '';
  const novoVal = Number(anterior) === anoAtual ? '' : anoAtual;

  l.metaAno = novoVal;
  atualizarSearchLivro(l);
  renderBadgesFicha(l);
  atualizarBotaoMetaFicha(l);
  renderAnelMeta();
  atualizarTela();
  try { localStorage.setItem(STORAGE_CACHE, JSON.stringify(dadosGlobais)); } catch (e) {}

  try {
    const res = await apiPost('toggle_meta', {
      aba: l.aba,
      linha: l.linha,
      titulo: l.titulo,
      metaAno: novoVal
    });
    showToast(novoVal ? ('🎯 ' + res.mensagem) : ('✓ ' + res.mensagem));
  } catch (err) {
    l.metaAno = anterior;
    atualizarSearchLivro(l);
    if (livroAberto && livroAberto.id === l.id) {
      renderBadgesFicha(l);
      atualizarBotaoMetaFicha(l);
    }
    renderAnelMeta();
    atualizarTela();
    showToast('❌ ' + err.message);
  }
}

function abrirModalLivro(l) {
  livroAberto = l;
  const anoAtual = getAnoAtual();
  const naMeta = Number(l.metaAno) === anoAtual;
  document.getElementById('mCoverPicker').classList.remove('open');
  document.getElementById('mTitulo').textContent = l.titulo;
  document.getElementById('mAutor').textContent = [l.autor, l.nacionalidade].filter(Boolean).join(' • ') || 'Autor não informado';

  const est = document.getElementById('mEstrelas');
  est.textContent = l.status === 'pendente' ? '' : (l.nota >= 1 && l.nota <= 5 ? '★'.repeat(l.nota) + '☆'.repeat(5-l.nota) + '  (' + l.nota + '/5)' : 'Sem nota ainda');

  renderBadgesFicha(l);

  const btnMetaHtml = '<button type="button" class="btn-pill btn-pill-meta' + (naMeta ? ' active' : '') + '" id="btnToggleMeta" onclick="toggleMetaLivro()">' +
    (naMeta ? ('🎯 Na Meta ' + anoAtual) : ('🎯 + Meta ' + anoAtual)) + '</button>';

  const bar = document.getElementById('mActionBar');
  if (l.status === 'pendente') {
    bar.innerHTML =
      '<button type="button" class="btn-pill btn-pill-green" onclick="iniciarDaFicha()">📖 Começar a ler agora</button>' +
      btnMetaHtml +
      '<button type="button" class="btn-pill" onclick="abrirModalEditar()">✏️ Editar</button>';
  } else {
    const btns = [];
    if (l.status === 'lendo') {
      btns.push('<button type="button" class="btn-pill btn-pill-primary" onclick="abrirModalProgresso(livroAberto)">📈 Progresso</button>');
    }
    if (l.aba !== '2019 e anteriores') {
      btns.push('<button type="button" class="btn-pill ' + (l.status === 'lendo' ? '' : 'btn-pill-primary') + '" onclick="abrirModalConcluir()">' + (l.status === 'lendo' ? '✅ Concluir' : '⭐ Editar Nota') + '</button>');
      btns.push(btnMetaHtml);
    }
    btns.push('<button type="button" class="btn-pill" onclick="abrirModalEditar()">✏️ Editar</button>');
    btns.push('<button type="button" class="btn-pill" onclick="abrirModalAvaliacao()">📝 Avaliar</button>');
    btns.push('<button type="button" class="btn-pill" onclick="toggleTrocarCapa()">🔄 Capa</button>');
    btns.push('<button type="button" class="btn-pill btn-pill-green" onclick="abrirEstudioStory(livroAberto)">📸 Story</button>');
    bar.innerHTML = btns.join('');
  }

  const img = document.getElementById('mCapa');
  if (l.capa) img.src = l.capa;
  else {
    img.removeAttribute('src');
    buscarCapasWeb(l.titulo, l.autor).then(capas => {
      if (!capas.length) return;
      l.capa = capas[0];
      if (livroAberto && livroAberto.id === l.id) img.src = capas[0];
      if (l.status !== 'pendente') apiPost('salvar_capa', { aba: l.aba, linha: l.linha, url: capas[0] }).catch(() => {});
    });
  }

  const ext = l.formato === 'Audio' ? (l.horas ? l.horas + ' (áudio)' : '—') : (l.paginas ? l.paginas + ' págs.' : '—');
  let itens = [];
  if (l.status === 'pendente') {
    itens = [['Origem','Fila de Pendentes'],['Extensão',ext],['Prioridade',l.prioridade || 'Média']];
  } else {
    const per = l.aba === '2019 e anteriores' ? (l.inicio || '—') : (l.inicio && l.termino ? l.inicio + ' → ' + l.termino : (l.inicio ? l.inicio + ' (Lendo)' : '—'));
    itens = [
      ['Aba / Ano', l.aba], ['Período', per], ['Extensão', ext],
      ['Int. Emocional', l.intEmocional ? l.intEmocional + '/10' : '—'],
      ['Int. Intelectual', l.intIntelectual ? l.intIntelectual + '/10' : '—'],
      ['Ritmo / Dif.', (l.ritmo || '—') + ' • ' + (l.dificuldade ? l.dificuldade + '/10' : '—')]
    ];
  }
  const grid = document.getElementById('mGrid');
  grid.innerHTML = '';
  itens.forEach(p => {
    const d = document.createElement('div'); d.className = 'detail-box';
    d.innerHTML = '<small></small><strong></strong>';
    d.firstChild.textContent = p[0]; d.lastChild.textContent = p[1];
    grid.appendChild(d);
  });

  const ondeBox = document.getElementById('mOndeLer');
  if (ondeBox) {
    if (l.status === 'pendente') {
      preencherBlocoOndeLer(ondeBox, l.titulo, l.autor, false);
      ondeBox.style.display = 'block';
    } else {
      ondeBox.style.display = 'none';
      ondeBox.innerHTML = '';
    }
  }

  const tb = document.getElementById('mTemaBlock'), ab = document.getElementById('mAmpliouBlock');
  if (l.status === 'pendente') { tb.style.display = 'none'; ab.style.display = 'none'; }
  else {
    const tt = [l.temaPrincipal, l.keywords ? 'Keywords: ' + l.keywords : ''].filter(Boolean).join('\n');
    tb.style.display = tt ? 'block' : 'none'; document.getElementById('mTema').textContent = tt;
    ab.style.display = 'block'; document.getElementById('mAmpliou').textContent = l.oQueAmpliou || 'Nenhuma reflexão registrada ainda.';
  }

  toggleFormCitacao(false);
  renderCitacoesModalLivro(l);
  abrirModal('bookModal');
}

/* ================= BANCO & SCANNER DE CITAÇÕES ================= */
function chaveLivroLocal(titulo, autor) {
  return normalizar(titulo) + '|' + normalizar(autor);
}

function getCitacoesDoLivro(livro) {
  if (!livro || !dadosGlobais || !Array.isArray(dadosGlobais.citacoes)) return [];
  const chaveAlvo = chaveLivroLocal(livro.titulo, livro.autor);
  const titAlvo = normalizar(livro.titulo);
  return dadosGlobais.citacoes.filter(c => {
    if (!c || !c.citacao) return false;
    if (c.chaveLivro && c.chaveLivro === chaveAlvo) return true;
    const cTit = normalizar(c.titulo);
    const cAut = normalizar(c.autor);
    if (cTit && cTit === titAlvo && (!cAut || !normalizar(livro.autor) || cAut === normalizar(livro.autor))) return true;
    return false;
  });
}

function renderCitacoesModalLivro(l) {
  const bloco = document.getElementById('mCitacoesBlock');
  const titEl = document.getElementById('mCitacoesTitulo');
  const listEl = document.getElementById('mCitacoesList');
  if (!bloco || !listEl || !l) return;

  const cits = getCitacoesDoLivro(l);
  if (l.status === 'pendente' && !cits.length) {
    bloco.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }

  bloco.style.display = 'block';
  if (titEl) titEl.textContent = '💬 Citações Favoritas' + (cits.length ? ' (' + cits.length + ')' : '');
  listEl.innerHTML = '';

  if (!cits.length) {
    listEl.innerHTML = '<div class="cit-empty">Nenhuma citação salva ainda — escaneie uma página/print com IA ou digite sua passagem favorita.</div>';
    return;
  }

  cits.slice().reverse().forEach(c => {
    const card = document.createElement('div');
    card.className = 'cit-card';

    const p = document.createElement('p');
    p.className = 'cit-quote-text';
    p.textContent = '“' + c.citacao + '”';
    card.appendChild(p);

    const foot = document.createElement('div');
    foot.className = 'cit-card-footer';

    const meta = document.createElement('span');
    meta.className = 'cit-meta';
    const partes = [];
    if (c.pagina) partes.push(/^\d+$/.test(c.pagina) ? ('pág. ' + c.pagina) : c.pagina);
    if (c.data) partes.push(c.data);
    meta.textContent = partes.join(' • ');
    foot.appendChild(meta);

    const acts = document.createElement('div');
    acts.className = 'cit-actions';

    const bCopy = document.createElement('button');
    bCopy.type = 'button';
    bCopy.className = 'cit-btn';
    bCopy.textContent = '📋 Copiar';
    bCopy.onclick = () => {
      const ref = [l.titulo, l.autor ? '(' + l.autor + ')' : ''].filter(Boolean).join(' ');
      const textoCopiado = '“' + c.citacao + '” — ' + ref + (c.pagina ? ', ' + (/^\d+$/.test(c.pagina) ? 'p. ' + c.pagina : c.pagina) : '');
      copiarTextoSeguro(textoCopiado);
      showToast('📋 Citação copiada!');
    };
    acts.appendChild(bCopy);

    const bStory = document.createElement('button');
    bStory.type = 'button';
    bStory.className = 'cit-btn cit-btn-story';
    bStory.textContent = '📸 Story';
    bStory.onclick = () => abrirEstudioStory(l, c.citacao, c.pagina);
    acts.appendChild(bStory);

    const bDel = document.createElement('button');
    bDel.type = 'button';
    bDel.className = 'cit-btn';
    bDel.title = 'Excluir citação';
    bDel.textContent = '🗑️';
    bDel.onclick = () => excluirCitacaoUI(c.id);
    acts.appendChild(bDel);

    foot.appendChild(acts);
    card.appendChild(foot);
    listEl.appendChild(card);
  });
}

function toggleFormCitacao(forcarEstado) {
  const box = document.getElementById('citFormBox');
  const btn = document.getElementById('btnToggleCitForm');
  if (!box) return;
  const abrir = typeof forcarEstado === 'boolean' ? forcarEstado : !box.classList.contains('open');
  box.classList.toggle('open', abrir);
  if (btn) btn.textContent = abrir ? '✕ Fechar' : '➕ Nova citação';

  const st = document.getElementById('citOcrStatus');
  if (st) st.textContent = '';
  if (!abrir) {
    const tx = document.getElementById('citTexto');
    const pg = document.getElementById('citPagina');
    if (tx) tx.value = '';
    if (pg) pg.value = '';
  } else {
    const tx = document.getElementById('citTexto');
    if (tx) setTimeout(() => tx.focus(), 60);
  }
}

async function aoEscolherImagemCitacao(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;

  const st = document.getElementById('citOcrStatus');
  const tx = document.getElementById('citTexto');
  const pg = document.getElementById('citPagina');
  if (st) st.textContent = '🤖 Transcrevendo passagem com IA...';
  showToast('🤖 Lendo a página com Gemini...');

  try {
    const b64 = await comprimirImagemParaIA(file, 1600);
    const res = await apiPost('transcrever_citacao', { imagemBase64: b64 });
    if (!res || !res.citacao) {
      if (st) st.textContent = '⚠️ Não consegui ler texto legível. Tente uma foto mais nítida.';
      showToast('⚠️ Nenhuma passagem encontrada na imagem.');
      return;
    }
    if (tx) tx.value = res.citacao;
    if (pg && res.pagina) pg.value = res.pagina;
    if (st) st.textContent = '✓ Transcrição pronta! Revise o texto e toque em Salvar.';
    showToast('✨ Passagem transcrita!');
  } catch (err) {
    if (st) st.textContent = '❌ Erro na transcrição: ' + err.message;
    showToast('❌ ' + err.message);
  }
}

async function salvarCitacaoUI() {
  if (!livroAberto) return;
  const tx = document.getElementById('citTexto');
  const pg = document.getElementById('citPagina');
  const btn = document.getElementById('btnSalvarCitacao');
  const citacao = tx ? tx.value.trim() : '';
  const pagina = pg ? pg.value.trim() : '';

  if (!citacao) {
    showToast('Digite ou escaneie o texto da citação antes de salvar.');
    if (tx) tx.focus();
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    const res = await apiPost('salvar_citacao', {
      titulo: livroAberto.titulo,
      autor: livroAberto.autor || '',
      pagina: pagina,
      citacao: citacao
    });
    if (!dadosGlobais.citacoes) dadosGlobais.citacoes = [];
    if (res && res.item) dadosGlobais.citacoes.push(res.item);
    try { localStorage.setItem(STORAGE_CACHE, JSON.stringify(dadosGlobais)); } catch (e) {}

    toggleFormCitacao(false);
    renderCitacoesModalLivro(livroAberto);
    renderBadgesFicha(livroAberto);
    showToast('💬 ' + (res && res.mensagem ? res.mensagem : 'Citação salva!'));
  } catch (err) {
    showToast('❌ ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Salvar';
  }
}

async function excluirCitacaoUI(id) {
  if (!id || !livroAberto || !dadosGlobais || !Array.isArray(dadosGlobais.citacoes)) return;
  if (!confirm('Excluir esta citação da planilha?')) return;

  const backup = dadosGlobais.citacoes.slice();
  dadosGlobais.citacoes = dadosGlobais.citacoes.filter(c => c.id !== id);
  renderCitacoesModalLivro(livroAberto);
  renderBadgesFicha(livroAberto);
  try { localStorage.setItem(STORAGE_CACHE, JSON.stringify(dadosGlobais)); } catch (e) {}

  try {
    await apiPost('excluir_citacao', { id: id });
    showToast('🗑️ Citação removida!');
  } catch (err) {
    dadosGlobais.citacoes = backup;
    if (livroAberto) {
      renderCitacoesModalLivro(livroAberto);
      renderBadgesFicha(livroAberto);
    }
    showToast('❌ ' + err.message);
  }
}

async function toggleTrocarCapa() {
  if (!livroAberto) return;
  const box = document.getElementById('mCoverPicker');
  const abrindo = !box.classList.contains('open');
  box.classList.toggle('open', abrindo);
  if (!abrindo) return;
  document.getElementById('mUrlCapaManual').value = livroAberto.capa || '';
  const alt = document.getElementById('mAltCovers'), msg = document.getElementById('mCoverMsg');
  alt.innerHTML = ''; msg.textContent = 'buscando...';
  const capas = await buscarCapasWeb(livroAberto.titulo, livroAberto.autor);
  if (!capas.length) { msg.textContent = 'cole uma URL abaixo'; return; }
  msg.textContent = 'toque na preferida:';
  capas.forEach(u => {
    const im = document.createElement('img'); im.className = 'alt-cover-img'; im.src = u;
    im.onclick = () => aplicarNovaCapa(u); alt.appendChild(im);
  });
}
function salvarCapaManual() { const u = document.getElementById('mUrlCapaManual').value.trim(); if (u) aplicarNovaCapa(u); }
async function aplicarNovaCapa(url) {
  if (!livroAberto) return;
  livroAberto.capa = url; document.getElementById('mCapa').src = url;
  document.getElementById('mCoverPicker').classList.remove('open');
  renderLendoAgora();
  showToast('Salvando capa...');
  try {
    await apiPost('salvar_capa', { aba: livroAberto.aba, linha: livroAberto.linha, url: url });
    showToast('✅ Capa salva!');
  } catch (e) { showToast('❌ ' + e.message); }
}

/* ================= NOVO LIVRO + ETAPA 4 (SCANNER TURBINADO & FOTO IA) ================= */
let html5QrScanner = null;
let scannerAtivo = false;
let scannerTravado = false;
let camerasDisponiveis = [];
let cameraIdxAtual = 0;
let zoomAtivo = false;
let luzAtiva = false;

function abrirModalNovo(destinoInicial) {
  pararScannerIsbn();
  const anoAtual = getAnoAtual();
  document.getElementById('formNovo').reset();
  document.getElementById('novoInicio').value = hojeIso();
  document.getElementById('novoBuscaCampo').value = '';
  document.getElementById('novoBuscaStatus').textContent = '';
  document.getElementById('novoNacStatus').textContent = '';
  document.getElementById('novoResultados').style.display = 'none';
  const selAno = document.getElementById('novoAnoAba');
  if (selAno && abasAnos.includes(String(anoAtual))) selAno.value = String(anoAtual);
  document.getElementById('novoMetaAnoLbl').textContent = anoAtual;
  document.getElementById('novoMetaCheck').checked = true;
  atualizarMetaBoxVisual('novo');
  setFormatoNovo('Físico');
  setDestinoNovo(destinoInicial === 'pendente' ? 'pendente' : 'leitura');
  abrirModal('modalNovo');
}

function setDestinoNovo(dest) {
  destinoNovo = dest === 'pendente' ? 'pendente' : 'leitura';
  const isPend = destinoNovo === 'pendente';
  document.querySelectorAll('.seg-btn[data-ndest]').forEach(b => b.classList.toggle('active', b.getAttribute('data-ndest') === destinoNovo));
  document.getElementById('grpNovoAnoAba').style.display = isPend ? 'none' : 'block';
  document.getElementById('novoAnoAba').required = !isPend;
  document.getElementById('grpNovoInicio').style.display = isPend ? 'none' : 'block';
  document.getElementById('grpNovoPrio').style.display = isPend ? 'block' : 'none';
  document.getElementById('grpNovoNac').style.display = isPend ? 'none' : 'block';
  document.getElementById('grpNovoCapa').style.display = isPend ? 'none' : 'block';
  document.getElementById('novoSub').textContent = isPend
    ? 'O livro entrará direto na sua fila de Pendentes.'
    : 'Se o livro estiver em Pendentes, ele sai de lá automaticamente.';
  document.getElementById('btnNovoSalvar').textContent = isPend ? 'Salvar em Pendentes' : 'Salvar Livro';
  setFormatoNovo(formatoNovo);
}

function getTrackVideoScanner() {
  const vid = document.querySelector('#isbnReader video');
  if (!vid || !vid.srcObject) return null;
  const tracks = vid.srcObject.getVideoTracks();
  return tracks && tracks.length ? tracks[0] : null;
}

async function aplicarOtimizacoesLente() {
  const track = getTrackVideoScanner();
  const btnZoom = document.getElementById('btnCamZoom');
  const btnLuz = document.getElementById('btnCamLuz');
  btnZoom.style.display = 'none';
  btnLuz.style.display = 'none';
  zoomAtivo = false;
  luzAtiva = false;
  btnZoom.classList.remove('active');
  btnLuz.classList.remove('active');

  if (!track) return;
  const caps = track.getCapabilities ? track.getCapabilities() : {};

  // Tenta forçar Full HD + foco contínuo automático
  try {
    const adv = [];
    if (caps.focusMode && caps.focusMode.includes('continuous')) adv.push({ focusMode: 'continuous' });
    await track.applyConstraints({
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      advanced: adv.length ? adv : undefined
    });
  } catch (e) {}

  if (caps.zoom && caps.zoom.max > 1.2) {
    btnZoom.style.display = 'inline-block';
  }
  if (caps.torch) {
    btnLuz.style.display = 'inline-block';
  }
}

async function toggleZoomScanner() {
  const track = getTrackVideoScanner();
  if (!track || !track.getCapabilities) return;
  const caps = track.getCapabilities();
  if (!caps.zoom) return;

  zoomAtivo = !zoomAtivo;
  const alvo = zoomAtivo ? Math.min(2.2, caps.zoom.max) : Math.max(1, caps.zoom.min || 1);
  try {
    await track.applyConstraints({ advanced: [{ zoom: alvo }] });
    const btn = document.getElementById('btnCamZoom');
    btn.classList.toggle('active', zoomAtivo);
    btn.textContent = zoomAtivo ? '🔍 Zoom 1x' : '🔍 Zoom 2x';
  } catch (e) {
    zoomAtivo = !zoomAtivo;
  }
}

async function toggleLuzScanner() {
  const track = getTrackVideoScanner();
  if (!track) return;
  luzAtiva = !luzAtiva;
  try {
    await track.applyConstraints({ advanced: [{ torch: luzAtiva }] });
    document.getElementById('btnCamLuz').classList.toggle('active', luzAtiva);
  } catch (e) {
    luzAtiva = !luzAtiva;
  }
}

async function iniciarCameraNoIndice(idx) {
  const status = document.getElementById('novoBuscaStatus');
  const formatos = typeof Html5QrcodeSupportedFormats !== 'undefined'
    ? [Html5QrcodeSupportedFormats.EAN_13, Html5QrcodeSupportedFormats.EAN_8, Html5QrcodeSupportedFormats.UPC_A]
    : undefined;

  html5QrScanner = new Html5Qrcode('isbnReader', {
    formatsToSupport: formatos,
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    verbose: false
  });

  const alvoCam = (camerasDisponiveis.length && camerasDisponiveis[idx])
    ? camerasDisponiveis[idx].id
    : { facingMode: 'environment' };

  const configScan = {
    fps: 12,
    qrbox: function(vw, vh) {
      return {
        width: Math.min(300, Math.round(vw * 0.86)),
        height: Math.min(130, Math.round(vh * 0.36))
      };
    }
  };

  await html5QrScanner.start(
    alvoCam,
    configScan,
    async function(decodedText) {
      if (scannerTravado) return;
      const limpo = String(decodedText || '').replace(/[^0-9Xx]/g, '');
      if (limpo.length < 10) return;
      scannerTravado = true;
      if (navigator.vibrate) navigator.vibrate(100);
      document.getElementById('novoBuscaCampo').value = limpo;
      await pararScannerIsbn();
      showToast('📷 ISBN lido: ' + limpo);
      buscarLivroNovoWeb();
    },
    function() {}
  );

  scannerAtivo = true;
  document.getElementById('btnScanIsbn').textContent = '⏹️ Parar Câmera';
  const nomeCam = (camerasDisponiveis[idx] && camerasDisponiveis[idx].label) ? camerasDisponiveis[idx].label : '';
  status.textContent = nomeCam ? ('lente: ' + nomeCam.slice(0, 26)) : 'aponte para o código de barras';
  setTimeout(aplicarOtimizacoesLente, 350);
}

async function toggleScannerIsbn() {
  if (scannerAtivo) {
    await pararScannerIsbn();
    return;
  }
  if (typeof Html5Qrcode === 'undefined') {
    showToast('❌ Biblioteca da câmera não carregou.');
    return;
  }

  const box = document.getElementById('scannerBox');
  const status = document.getElementById('novoBuscaStatus');
  box.classList.add('open');
  status.textContent = 'abrindo câmera...';
  scannerTravado = false;

  try {
    // Lista todas as câmeras e prioriza as traseiras (lente principal primeiro)
    try {
      const todas = await Html5Qrcode.getCameras();
      if (todas && todas.length) {
        const traseiras = todas.filter(c => /back|rear|traseir|environment/i.test(c.label || ''));
        const outras = todas.filter(c => !traseiras.includes(c));
        camerasDisponiveis = traseiras.concat(outras);
        cameraIdxAtual = 0;
        document.getElementById('btnCamLente').style.display = camerasDisponiveis.length > 1 ? 'inline-block' : 'none';
      }
    } catch (e) {
      camerasDisponiveis = [];
    }

    await iniciarCameraNoIndice(cameraIdxAtual);
  } catch (err) {
    box.classList.remove('open');
    status.textContent = 'câmera indisponível';
    showToast('❌ Não foi possível abrir a câmera: ' + (err.message || err));
  }
}

async function trocarLenteScanner() {
  if (camerasDisponiveis.length < 2) return;
  cameraIdxAtual = (cameraIdxAtual + 1) % camerasDisponiveis.length;
  if (html5QrScanner && scannerAtivo) {
    try { await html5QrScanner.stop(); html5QrScanner.clear(); } catch (e) {}
    html5QrScanner = null;
    scannerAtivo = false;
  }
  try {
    await iniciarCameraNoIndice(cameraIdxAtual);
    showToast('🔄 Lente ' + (cameraIdxAtual + 1) + ' de ' + camerasDisponiveis.length);
  } catch (err) {
    showToast('❌ Falha ao trocar lente: ' + (err.message || err));
  }
}

async function pararScannerIsbn() {
  const box = document.getElementById('scannerBox');
  if (box) box.classList.remove('open');
  const btn = document.getElementById('btnScanIsbn');
  if (btn) btn.textContent = '📷 Escanear ISBN';
  if (html5QrScanner) {
    try {
      if (scannerAtivo) await html5QrScanner.stop();
      html5QrScanner.clear();
    } catch (e) {}
    html5QrScanner = null;
  }
  scannerAtivo = false;
  scannerTravado = false;
  zoomAtivo = false;
  luzAtiva = false;
}

function comprimirImagemParaIA(file, maxDim) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler foto.'));
    reader.onload = ev => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const escala = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * escala);
        c.height = Math.round(img.height * escala);
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function aoTirarFotoCapaNovo(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;

  await pararScannerIsbn();
  const status = document.getElementById('novoBuscaStatus');
  status.textContent = '🤖 Lendo a capa com IA...';
  showToast('🤖 Identificando livro pela capa...');

  try {
    const b64 = await comprimirImagemParaIA(file, 900);
    const res = await apiPost('identificar_capa', { imagemBase64: b64 });

    if (!res || (!res.titulo && !res.autor)) {
      status.textContent = 'não consegui ler a capa';
      showToast('⚠️ Não foi possível identificar o livro. Tente uma foto mais nítida.');
      return;
    }

    if (res.titulo) document.getElementById('novoTitulo').value = res.titulo;
    if (res.autor) {
      document.getElementById('novoAutor').value = res.autor;
      autoNacNovo(true);
    }

    const termo = [res.titulo, res.autor].filter(Boolean).join(' ');
    document.getElementById('novoBuscaCampo').value = termo;
    status.textContent = '✓ IA identificou! Buscando detalhes...';
    showToast('✨ Identificado: ' + res.titulo);
    buscarLivroNovoWeb();
  } catch (err) {
    status.textContent = 'erro na IA';
    showToast('❌ ' + err.message);
  }
}

function setFormatoNovo(fmt) {
  formatoNovo = fmt;
  document.querySelectorAll('.seg-btn[data-nfmt]').forEach(b => b.classList.toggle('active', b.getAttribute('data-nfmt') === fmt));
  document.getElementById('grpNovoPags').style.display = fmt === 'Audio' ? 'none' : 'block';
  document.getElementById('grpNovoHoras').style.display = (fmt === 'Audio' && destinoNovo !== 'pendente') ? 'block' : 'none';
}
async function buscarLivroNovoWeb() {
  const bruto = document.getElementById('novoBuscaCampo').value.trim();
  const status = document.getElementById('novoBuscaStatus'), lista = document.getElementById('novoResultados'), btn = document.getElementById('btnNovoBuscar');
  if (!bruto) { status.textContent = 'Digite ISBN ou Título'; return; }
  const dig = bruto.replace(/[^0-9Xx]/g, '');
  const ehIsbn = /^\d{10}(\d{3})?$|^\d{9}[Xx]$/.test(dig);
  btn.disabled = true; btn.textContent = '...'; lista.style.display = 'none'; lista.innerHTML = '';
  status.textContent = ehIsbn ? 'Buscando em 4 bases...' : 'Buscando em 3 bases...';

  let res = [];
  try {
    if (ehIsbn) {
      const [brR, gbR, olR, apR] = await Promise.allSettled([
        consultarBrasilApiIsbn(dig),
        consultarGoogleBooks('isbn:' + dig, 5, false),
        consultarOpenLibrary(dig, 4, true),
        consultarAppleBooks('', dig)
      ]);
      const fontes = {
        brasilApi: brR.status === 'fulfilled' ? brR.value : [],
        google: gbR.status === 'fulfilled' ? gbR.value : [],
        openLibrary: olR.status === 'fulfilled' ? olR.value : [],
        apple: apR.status === 'fulfilled' ? apR.value : []
      };
      res = mesclarResultadosLivros(fontes, true);

      if (res.length && !res[0].capa && res[0].titulo) {
        status.textContent = 'Buscando capa...';
        const qCapa = [res[0].titulo, res[0].autor].filter(Boolean).join(' ');
        const [apC, gbC] = await Promise.allSettled([
          consultarAppleBooks(qCapa, ''),
          consultarGoogleBooks(qCapa, 3, true)
        ]);
        const extraAp = apC.status === 'fulfilled' ? apC.value.find(x => x.capa) : null;
        const extraGb = gbC.status === 'fulfilled' ? gbC.value.find(x => x.capa) : null;
        const achou = extraAp || extraGb;
        if (achou && achou.capa) {
          res[0].capa = achou.capa;
          if (achou.fonte && !res[0].fontes.includes(achou.fonte)) res[0].fontes.push(achou.fonte);
        }
      }
    } else {
      const [gbPtR, apR, olR] = await Promise.allSettled([
        consultarGoogleBooks(bruto, 6, true),
        consultarAppleBooks(bruto, ''),
        consultarOpenLibrary(bruto, 5, false)
      ]);
      let googleRes = gbPtR.status === 'fulfilled' ? gbPtR.value : [];
      if (!googleRes.length) {
        googleRes = await consultarGoogleBooks(bruto, 6, false);
      }
      res = mesclarResultadosLivros({
        brasilApi: [],
        google: googleRes,
        apple: apR.status === 'fulfilled' ? apR.value : [],
        openLibrary: olR.status === 'fulfilled' ? olR.value : []
      }, false);
    }
  } catch (e) {}

  btn.disabled = false; btn.textContent = 'Buscar';
  if (!res.length) { status.textContent = 'Nada encontrado.'; return; }

  status.textContent = res.length === 1 ? '1 resultado combinado:' : res.length + ' resultados:';
  lista.style.display = 'flex';
  res.forEach(l => {
    const div = document.createElement('div');
    div.className = 'api-item';
    div.onclick = () => {
      if (l.titulo) document.getElementById('novoTitulo').value = l.titulo;
      if (l.autor) document.getElementById('novoAutor').value = l.autor;
      if (l.ano) document.getElementById('novoAnoPub').value = l.ano;
      if (l.paginas) document.getElementById('novoPags').value = l.paginas;
      if (l.capa) document.getElementById('novoCapa').value = l.capa;
      lista.style.display = 'none'; status.textContent = 'Preenchido!';
      document.getElementById('novoNac').value = ''; autoNacNovo(true);
    };

    if (l.capa) {
      const img = document.createElement('img');
      img.className = 'api-thumb';
      img.src = l.capa;
      img.alt = '';
      div.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'api-thumb';
      div.appendChild(ph);
    }

    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0;';

    const titEl = document.createElement('div');
    titEl.style.cssText = 'font-weight:600;font-size:13px;';
    titEl.textContent = l.titulo;
    info.appendChild(titEl);

    const metaEl = document.createElement('div');
    metaEl.style.cssText = 'font-size:11px;color:var(--muted);';
    metaEl.textContent = [l.autor, l.editora, l.ano, l.paginas ? l.paginas + 'p' : ''].filter(Boolean).join(' • ');
    info.appendChild(metaEl);

    if (l.fontes && l.fontes.length) {
      const badgeEl = document.createElement('span');
      badgeEl.className = 'api-src-badge';
      badgeEl.textContent = l.fontes.join(' + ');
      info.appendChild(badgeEl);
    }

    div.appendChild(info);
    lista.appendChild(div);
  });
}
async function autoNacNovo(forcar) {
  if (destinoNovo === 'pendente') return;
  const autor = document.getElementById('novoAutor').value.trim(), campo = document.getElementById('novoNac'), st = document.getElementById('novoNacStatus');
  if (!autor || (!forcar && campo.value.trim())) return;
  st.textContent = 'buscando...';
  const r = await consultarNacionalidadeAutor(autor);
  if (r.valor) { campo.value = r.valor; st.textContent = r.origem; } else st.textContent = '';
}
async function salvarNovoV3(e) {
  e.preventDefault();
  const btn = document.getElementById('btnNovoSalvar');
  const isPend = destinoNovo === 'pendente';
  const metaAno = document.getElementById('novoMetaCheck').checked ? getAnoAtual() : '';
  btn.disabled = true; btn.textContent = 'Salvando...';
  try {
    const payload = {
      destino: destinoNovo,
      anoAba: isPend ? 'Pendentes' : document.getElementById('novoAnoAba').value,
      titulo: document.getElementById('novoTitulo').value,
      autor: document.getElementById('novoAutor').value,
      anoPublicacao: document.getElementById('novoAnoPub').value,
      formato: formatoNovo,
      paginas: document.getElementById('novoPags').value,
      metaAno: metaAno
    };
    if (isPend) {
      payload.prioridade = document.getElementById('novoPrio').value;
    } else {
      payload.nacionalidade = document.getElementById('novoNac').value;
      payload.inicio = document.getElementById('novoInicio').value;
      payload.horas = document.getElementById('novoHoras').value;
      payload.capa = document.getElementById('novoCapa').value;
    }
    const res = await apiPost('novo_livro', payload);
    fecharModal('modalNovo'); showToast('✅ ' + res.mensagem); carregarBiblioteca(true);
  } catch (err) { showToast('❌ ' + err.message); }
  finally { btn.disabled = false; btn.textContent = isPend ? 'Salvar em Pendentes' : 'Salvar Livro'; }
}

/* ================= EDITAR DADOS DO LIVRO ================= */
let livroEditando = null;
let formatoEdit = 'Físico';

function abrirModalEditar() {
  if (!livroAberto) return;
  const l = livroAberto;
  livroEditando = l;
  fecharModal('bookModal');

  const isPend = l.status === 'pendente' || l.aba === 'Pendentes';
  const isAntigo = l.aba === '2019 e anteriores';
  const anoAtual = getAnoAtual();
  anoMetaEditando = (l.metaAno && Number(l.metaAno) !== anoAtual) ? Number(l.metaAno) : anoAtual;

  document.getElementById('editSub').textContent = (isPend ? 'Fila de Pendentes' : 'Aba ' + l.aba) + ' • Linha ' + l.linha;
  document.getElementById('editTitulo').value = l.titulo || '';
  document.getElementById('editAutor').value = l.autor || '';
  document.getElementById('editNac').value = l.nacionalidade || '';
  document.getElementById('editNacStatus').textContent = '';
  document.getElementById('editAnoPub').value = l.anoPublicacao || '';
  document.getElementById('editPags').value = l.paginas || '';
  document.getElementById('editHoras').value = l.horas || '';
  document.getElementById('editCapa').value = l.capa || '';

  const pNorm = normalizarPrioridade(l.prioridade);
  document.getElementById('editPrio').value = pNorm === 'alta' ? 'Alta' : (pNorm === 'baixa' ? 'Baixa' : 'Média');

  document.getElementById('grpEditNac').style.display = isPend ? 'none' : 'block';
  document.getElementById('grpEditPrio').style.display = isPend ? 'block' : 'none';
  document.getElementById('grpEditInicio').style.display = (!isPend && !isAntigo) ? 'block' : 'none';
  document.getElementById('grpEditTermino').style.display = (!isPend && !isAntigo) ? 'block' : 'none';
  document.getElementById('grpEditInicioTexto').style.display = isAntigo ? 'block' : 'none';
  document.getElementById('grpEditCapa').style.display = isPend ? 'none' : 'block';
  document.getElementById('grpEditMeta').style.display = isAntigo ? 'none' : 'block';

  document.getElementById('editMetaAnoLbl').textContent = anoMetaEditando;
  document.getElementById('editMetaCheck').checked = Boolean(l.metaAno && Number(l.metaAno) === anoMetaEditando);
  atualizarMetaBoxVisual('edit');

  document.getElementById('editInicio').value = (!isPend && !isAntigo) ? brParaIso(l.inicio) : '';
  document.getElementById('editTermino').value = (!isPend && !isAntigo) ? brParaIso(l.termino) : '';
  document.getElementById('editInicioTexto').value = isAntigo ? (l.inicio || '') : '';

  setFormatoEditar(l.formato || 'Físico');
  abrirModal('modalEditar');
}

function setFormatoEditar(fmt) {
  formatoEdit = fmt;
  const isPend = livroEditando && (livroEditando.status === 'pendente' || livroEditando.aba === 'Pendentes');
  document.querySelectorAll('.seg-btn[data-efmt]').forEach(b => b.classList.toggle('active', b.getAttribute('data-efmt') === fmt));
  document.getElementById('grpEditPags').style.display = fmt === 'Audio' ? 'none' : 'block';
  document.getElementById('grpEditHoras').style.display = (fmt === 'Audio' && !isPend) ? 'block' : 'none';
}

async function autoNacEditar(forcar) {
  if (livroEditando && (livroEditando.status === 'pendente' || livroEditando.aba === 'Pendentes')) return;
  const autor = document.getElementById('editAutor').value.trim(), campo = document.getElementById('editNac'), st = document.getElementById('editNacStatus');
  if (!autor || (!forcar && campo.value.trim())) return;
  st.textContent = 'buscando...';
  const r = await consultarNacionalidadeAutor(autor);
  if (r.valor) { campo.value = r.valor; st.textContent = r.origem; } else st.textContent = '';
}

async function salvarEdicaoV3(e) {
  e.preventDefault();
  if (!livroEditando) return;
  const btn = document.getElementById('btnEditSalvar');
  const isPend = livroEditando.status === 'pendente' || livroEditando.aba === 'Pendentes';
  const isAntigo = livroEditando.aba === '2019 e anteriores';

  btn.disabled = true; btn.textContent = 'Salvando...';
  try {
    const payload = {
      aba: livroEditando.aba,
      linha: livroEditando.linha,
      tituloOriginal: livroEditando.titulo,
      titulo: document.getElementById('editTitulo').value,
      autor: document.getElementById('editAutor').value,
      anoPublicacao: document.getElementById('editAnoPub').value,
      formato: formatoEdit,
      paginas: document.getElementById('editPags').value
    };
    if (!isAntigo) {
      payload.metaAno = document.getElementById('editMetaCheck').checked ? anoMetaEditando : '';
    }
    if (isPend) {
      payload.prioridade = document.getElementById('editPrio').value;
    } else {
      payload.nacionalidade = document.getElementById('editNac').value;
      payload.inicio = isAntigo ? document.getElementById('editInicioTexto').value : document.getElementById('editInicio').value;
      if (!isAntigo) payload.termino = document.getElementById('editTermino').value;
      payload.horas = document.getElementById('editHoras').value;
      payload.capa = document.getElementById('editCapa').value;
    }

    const res = await apiPost('editar_livro', payload);
    fecharModal('modalEditar'); showToast('✅ ' + res.mensagem); carregarBiblioteca(true);
  } catch (err) { showToast('❌ ' + err.message); }
  finally { btn.disabled = false; btn.textContent = 'Salvar Alterações'; }
}

/* ================= CONCLUIR & AVALIAÇÃO ================= */
function abrirModalConcluir() {
  if (!livroAberto) return;
  fecharModal('bookModal');
  document.getElementById('concTitulo').textContent = livroAberto.titulo;
  document.getElementById('concSub').textContent = (livroAberto.autor || 'Sem autor') + ' • Aba ' + livroAberto.aba;
  document.getElementById('concTermino').value = brParaIso(livroAberto.termino) || hojeIso();
  setNotaConc(livroAberto.nota || '');
  abrirModal('modalConcluir');
}
function setNotaConc(v) {
  notaConcAtual = v ? Number(v) : '';
  document.querySelectorAll('#concStars .star-btn').forEach(b => b.classList.toggle('active', notaConcAtual && Number(b.getAttribute('data-v')) <= notaConcAtual));
  document.getElementById('concNotaTxt').textContent = notaConcAtual ? notaConcAtual + ' / 5' : '';
}
async function salvarConclusaoV3(abrirStory) {
  if (!livroAberto) return;
  const livroRef = Object.assign({}, livroAberto, { termino: document.getElementById('concTermino').value, nota: notaConcAtual });
  const btn = document.getElementById('btnConcSalvar'), btnSt = document.getElementById('btnConcStory');
  btn.disabled = true; btnSt.disabled = true; btn.textContent = 'Salvando...';
  try {
    const res = await apiPost('concluir', { anoAba: livroAberto.aba, linha: livroAberto.linha, titulo: livroAberto.titulo, termino: livroRef.termino, nota: notaConcAtual });
    fecharModal('modalConcluir'); showToast('✅ ' + res.mensagem); carregarBiblioteca(true);
    if (abrirStory) abrirEstudioStory(livroRef);
  } catch (err) { showToast('❌ ' + err.message); }
  finally { btn.disabled = false; btnSt.disabled = false; btn.textContent = 'Salvar Conclusão'; }
}

function abrirModalAvaliacao() {
  if (!livroAberto) return;
  const l = livroAberto; fecharModal('bookModal');
  document.getElementById('avTitulo').textContent = l.titulo;
  document.getElementById('avSub').textContent = [l.autor, 'Aba ' + l.aba, l.nota ? l.nota + '/5 ★' : 'Sem nota'].filter(Boolean).join(' • ');
  setAvPill('recomenda', l.recomenda); setAvPill('releria', l.releria);
  document.getElementById('avBibVida').checked = Boolean(l.bibVida); atualizarAvBibVisual();
  setAvScale('intEmocional', l.intEmocional); setAvScale('intIntelectual', l.intIntelectual);
  setAvPill('ritmo', l.ritmo); setAvScale('dificuldade', l.dificuldade);
  document.getElementById('avTema').value = l.temaPrincipal || '';
  document.getElementById('avKeywords').value = l.keywords || '';
  document.getElementById('avAmpliou').value = l.oQueAmpliou || '';
  setAvPill('aindaPenso', l.aindaPenso); setAvPill('queroConversar', l.queroConversar);
  abrirModal('modalAvaliacao');
}
function toggleAvPill(c, v) { setAvPill(c, avEstado[c] === v ? '' : v); }
function setAvPill(c, v) {
  avEstado[c] = v || '';
  const g = document.querySelector('[data-avpill="' + c + '"]');
  if (g) g.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-val') === avEstado[c]));
}
function toggleAvScale(c, n) { setAvScale(c, Number(avEstado[c]) === Number(n) ? '' : Number(n)); }
function setAvScale(c, n) {
  avEstado[c] = n ? Number(n) : '';
  const box = document.getElementById('avScale-' + c);
  if (box) box.querySelectorAll('.scale-btn').forEach(b => b.classList.toggle('active', Number(b.getAttribute('data-val')) === Number(avEstado[c])));
}
function atualizarAvBibVisual() { document.getElementById('avBibBox').classList.toggle('checked', document.getElementById('avBibVida').checked); }
async function salvarAvaliacaoV3() {
  if (!livroAberto) return;
  const btn = document.getElementById('btnAvSalvar');
  btn.disabled = true; btn.textContent = 'Salvando...';
  try {
    const res = await apiPost('avaliar', {
      anoAba: livroAberto.aba, linha: livroAberto.linha, titulo: livroAberto.titulo,
      recomenda: avEstado.recomenda, releria: avEstado.releria, bibVida: document.getElementById('avBibVida').checked,
      intEmocional: avEstado.intEmocional, intIntelectual: avEstado.intIntelectual, ritmo: avEstado.ritmo, dificuldade: avEstado.dificuldade,
      keywords: document.getElementById('avKeywords').value, temaPrincipal: document.getElementById('avTema').value,
      oQueAmpliou: document.getElementById('avAmpliou').value, aindaPenso: avEstado.aindaPenso, queroConversar: avEstado.queroConversar
    });
    fecharModal('modalAvaliacao'); showToast('✅ ' + res.mensagem); carregarBiblioteca(true);
  } catch (err) { showToast('❌ ' + err.message); }
  finally { btn.disabled = false; btn.textContent = 'Salvar Avaliação'; }
}

/* ================= SORTEADOR & INICIAR PENDENTE ================= */
function abrirModalSorteador() {
  if (!dadosGlobais) return;
  setAbaSorteador('rapido');
  sorteadosSessao = []; abrirModal('modalSorteador'); executarSorteioV3();
}
function executarSorteioV3() {
  const todosPends = (dadosGlobais.livros || []).filter(l => l.status === 'pendente');
  const doAno = (dadosGlobais.livros || []).filter(l => l.aba === (abasAnos[0] || '')).slice(-5);
  const pags = doAno.map(r => r.paginas).filter(p => p > 0), anos = doAno.map(r => r.anoPublicacao).filter(a => a > 1000);
  const autores = doAno.map(r => (r.autor || '').toLowerCase());
  const cFmt = {}; doAno.forEach(r => { if (r.formato) cFmt[r.formato] = (cFmt[r.formato] || 0) + 1; });
  let fmtDom = '', maxF = 0; Object.keys(cFmt).forEach(k => { if (cFmt[k] > maxF) { maxF = cFmt[k]; fmtDom = k; } });
  const mediaPags = pags.length ? Math.round(pags.reduce((a,b) => a+b, 0) / pags.length) : 0;
  const mediaAno = anos.length ? Math.round(anos.reduce((a,b) => a+b, 0) / anos.length) : 0;

  const resumo = [];
  if (mediaPags) resumo.push('média ' + mediaPags + 'p');
  if (fmtDom) resumo.push('maioria ' + escapeHtml(fmtDom));
  if (mediaAno) resumo.push('época ' + mediaAno);
  document.getElementById('sortContexto').innerHTML = '<strong>' + todosPends.length + ' livros</strong> na fila' + (resumo.length ? '<br>Últimas ' + doAno.length + ': <strong>' + resumo.join(' • ') + '</strong>' : '');

  const fPrio = document.getElementById('sortPrio').value, fFmt = document.getElementById('sortFmt').value;
  const cands = todosPends.filter(l => {
    const p = normalizarPrioridade(l.prioridade);
    if (fPrio === 'alta' && p !== 'alta') return false;
    if (fPrio === 'alta_media' && p !== 'alta' && p !== 'media') return false;
    if (fFmt !== 'todos' && l.formato !== fFmt) return false;
    return true;
  });
  if (!cands.length) {
    document.getElementById('sortBody').style.display = 'none';
    document.getElementById('sortEmpty').style.display = 'block';
    document.getElementById('sortEmpty').textContent = 'Nenhum livro combina com esses filtros.';
    return;
  }
  let naoV = cands.filter(l => !sorteadosSessao.includes(l.linha));
  if (!naoV.length) { sorteadosSessao = []; naoV = cands; }

  const aval = naoV.map(l => {
    let peso = 2; const mot = []; const p = normalizarPrioridade(l.prioridade);
    if (p === 'alta') { peso = 5; mot.push('Prioridade Alta na sua fila'); } else if (p === 'media') peso = 3; else peso = 1.5;
    if (fmtDom && l.formato && l.formato !== fmtDom) { peso += 2.5; mot.push('Varia o formato (' + l.formato + ' vs ' + fmtDom + ')'); }
    if (mediaPags && l.paginas) {
      if (mediaPags >= 340 && l.paginas <= 280) { peso += 2.5; mot.push('Mais enxuto (' + l.paginas + 'p) para variar dos calhamaços'); }
      else if (mediaPags <= 250 && l.paginas >= 380) { peso += 2; mot.push('Mais longo (' + l.paginas + 'p) para variar das leituras curtas'); }
    }
    if (mediaAno && l.anoPublicacao) {
      if (mediaAno >= 2016 && l.anoPublicacao <= 2005) { peso += 2; mot.push('Obra mais antiga (' + l.anoPublicacao + ') para quebrar a sequência recente'); }
      else if (mediaAno <= 2005 && l.anoPublicacao >= 2018) { peso += 1.5; mot.push('Mais contemporâneo (' + l.anoPublicacao + ')'); }
    }
    if (l.autor && autores.includes(l.autor.toLowerCase())) peso *= 0.15;
    else if (l.autor && autores.length && mot.length < 2) mot.push('Autor diferente das suas leituras recentes');
    if (!mot.length) mot.push('Ótima opção para renovar a fila');
    return { livro: l, peso: Math.max(peso, 0.2), motivos: mot };
  });

  let r = Math.random() * aval.reduce((a,b) => a + b.peso, 0);
  let esc = aval[0];
  for (let i = 0; i < aval.length; i++) { r -= aval[i].peso; if (r <= 0) { esc = aval[i]; break; } }

  livroSorteadoAtual = esc.livro; capaSorteadaAtual = ''; sorteadosSessao.push(livroSorteadoAtual.linha);
  document.getElementById('sortEmpty').style.display = 'none'; document.getElementById('sortBody').style.display = 'block';
  document.getElementById('sortTitulo').textContent = livroSorteadoAtual.titulo;
  document.getElementById('sortAutor').textContent = livroSorteadoAtual.autor || 'Sem autor';
  const b = ['<span class="tag tag-pend">Prioridade ' + escapeHtml(livroSorteadoAtual.prioridade||'Média') + '</span>', '<span class="tag">' + escapeHtml(livroSorteadoAtual.formato||'Físico') + '</span>'];
  if (livroSorteadoAtual.paginas) b.push('<span class="tag">' + escapeHtml(livroSorteadoAtual.paginas) + 'p</span>');
  if (livroSorteadoAtual.anoPublicacao) b.push('<span class="tag">' + escapeHtml(livroSorteadoAtual.anoPublicacao) + '</span>');
  document.getElementById('sortBadges').innerHTML = b.join('');
  const ul = document.getElementById('sortMotivos'); ul.innerHTML = '';
  esc.motivos.forEach(m => { const li = document.createElement('li'); li.textContent = m; ul.appendChild(li); });

  const img = document.getElementById('sortCapa'); img.removeAttribute('src');
  buscarCapasWeb(livroSorteadoAtual.titulo, livroSorteadoAtual.autor).then(capas => {
    if (livroSorteadoAtual && livroSorteadoAtual.linha === esc.livro.linha && capas.length) {
      capaSorteadaAtual = capas[0]; img.src = capas[0];
    }
  });
}

function iniciarDoSorteador() { if (!livroSorteadoAtual) return; fecharModal('modalSorteador'); abrirModalIniciar(livroSorteadoAtual, capaSorteadaAtual); }
function iniciarDaFicha() { if (!livroAberto) return; fecharModal('bookModal'); abrirModalIniciar(livroAberto, livroAberto.capa || ''); }
async function abrirModalIniciar(livro, capa) {
  livroIniciando = livro; capaIniciando = capa || '';
  document.getElementById('iniTitulo').textContent = livro.titulo;
  document.getElementById('iniSub').textContent = (livro.autor || 'Sem autor') + ' • Sai de Pendentes automaticamente';
  document.getElementById('iniData').value = hojeIso();
  document.getElementById('iniGrpHoras').style.display = livro.formato === 'Audio' ? 'block' : 'none';
  document.getElementById('iniHoras').value = ''; document.getElementById('iniNac').value = '';
  document.getElementById('iniNacHint').textContent = 'buscando...';
  abrirModal('modalIniciar');
  const res = await consultarNacionalidadeAutor(livro.autor);
  document.getElementById('iniNac').value = res.valor; document.getElementById('iniNacHint').textContent = res.origem;
}
async function confirmarIniciarPendenteV3() {
  if (!livroIniciando) return;
  const btn = document.getElementById('btnIniSalvar');
  btn.disabled = true; btn.textContent = 'Transferindo...';
  try {
    const res = await apiPost('iniciar_pendente', {
      linhaPendente: livroIniciando.linha, anoAba: document.getElementById('iniAnoAba').value,
      titulo: livroIniciando.titulo, autor: livroIniciando.autor, nacionalidade: document.getElementById('iniNac').value,
      inicio: document.getElementById('iniData').value, anoPublicacao: livroIniciando.anoPublicacao,
      formato: livroIniciando.formato, paginas: livroIniciando.paginas, horas: document.getElementById('iniHoras').value,
      capa: capaIniciando, metaAno: livroIniciando.metaAno || ''
    });
    fecharModal('modalIniciar'); showToast('✅ ' + res.mensagem); carregarBiblioteca(true);
  } catch (err) { showToast('❌ ' + err.message); }
  finally { btn.disabled = false; btn.textContent = '✓ Confirmar'; }
}

/* ================= NERD STATS (+ SIDE QUEST MENSAL) ================= */
function parseMinutosCliente(t) { const m = String(t||'').trim().match(/^(\d{1,3}):(\d{2})/); return m ? Number(m[1])*60 + Number(m[2]) : 0; }
function toggleNerdStats(forcarEstado) {
  if (!dadosGlobais) return;
  statsAberto = (typeof forcarEstado === 'boolean') ? forcarEstado : !statsAberto;
  document.getElementById('explorePanel').style.display = statsAberto ? 'none' : 'block';
  document.getElementById('shelvesWrap').style.display = statsAberto ? 'none' : 'block';
  const rnWrap = document.getElementById('readingNowWrap');
  if (rnWrap) rnWrap.style.display = statsAberto ? 'none' : (rnWrap.classList.contains('open') ? 'block' : 'none');
  document.getElementById('statsView').classList.toggle('open', statsAberto);

  const btn = document.getElementById('btnToggleStats');
  if (btn) {
    btn.textContent = statsAberto ? '📚 Estante' : '📊 Nerd Stats';
    btn.style.background = statsAberto ? 'var(--ink)' : '';
    btn.style.color = statsAberto ? 'var(--paper)' : '';
  }
  document.getElementById('mnav-estante').classList.toggle('active', !statsAberto);
  document.getElementById('mnav-stats').classList.toggle('active', statsAberto);

  if (statsAberto) {
    const sel = document.getElementById('statsAnoFiltro');
    const atual = sel.value || 'todos';
    sel.innerHTML = '<option value="todos">Todos os anos</option>';
    (dadosGlobais.abasLeitura || []).forEach(a => { const o = document.createElement('option'); o.value = a; o.textContent = a; sel.appendChild(o); });
    sel.value = atual;
    renderNerdStats();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
function destruirGrafico(id) { if (graficosAtivos[id]) { graficosAtivos[id].destroy(); delete graficosAtivos[id]; } }

let livrosPorMesStats = [];
let mesSelecionadoStats = -1;
let filtroAnoStatsAtual = 'todos';

function calcularCoresChMensal(contMes, maxMes, mesSel) {
  return contMes.map((v, i) => {
    if (i === mesSel) return '#2e6f4c';
    return (v > 0 && v === maxMes) ? '#b85d4b' : '#b88b5a';
  });
}

function atualizarDestaqueChMensal() {
  const ch = graficosAtivos.chMensal;
  if (!ch) return;
  const contMes = livrosPorMesStats.map(arr => arr.length);
  const maxMes = Math.max.apply(null, contMes);
  ch.data.datasets[0].backgroundColor = calcularCoresChMensal(contMes, maxMes, mesSelecionadoStats);
  ch.update();
}

function fecharDrilldownMes(atualizarGrafico) {
  mesSelecionadoStats = -1;
  const box = document.getElementById('monthDrilldown');
  if (box) box.classList.remove('open');
  if (atualizarGrafico !== false) atualizarDestaqueChMensal();
}

function abrirDrilldownMes(mesIdx, silencioso) {
  const mesesCompletos = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const lista = (livrosPorMesStats[mesIdx] || []).slice().sort((a, b) => (brParaIso(b.termino) || '').localeCompare(brParaIso(a.termino) || ''));
  const box = document.getElementById('monthDrilldown');
  const titleEl = document.getElementById('monthDdTitle');
  const listEl = document.getElementById('monthDdList');
  if (!box || !titleEl || !listEl || !lista.length) return;

  mesSelecionadoStats = mesIdx;
  const filtroAno = document.getElementById('statsAnoFiltro').value;
  const sufixoAno = filtroAno === 'todos' ? ' (todos os anos)' : ' de ' + filtroAno;
  titleEl.textContent = '📅 ' + mesesCompletos[mesIdx] + sufixoAno + ' — ' + lista.length + (lista.length === 1 ? ' livro' : ' livros');

  listEl.innerHTML = '';
  lista.forEach(l => {
    const row = document.createElement('div');
    row.className = 'month-book-row';
    row.onclick = () => abrirModalLivro(l);

    const info = document.createElement('div');
    info.className = 'month-book-info';

    const name = document.createElement('div');
    name.className = 'month-book-name';
    name.textContent = (l.bibVida ? '🏆 ' : '') + l.titulo;

    const meta = document.createElement('div');
    meta.className = 'month-book-meta';
    meta.textContent = [l.autor, l.termino, l.formato].filter(Boolean).join(' • ');

    info.appendChild(name);
    info.appendChild(meta);
    row.appendChild(info);

    if (l.nota >= 1 && l.nota <= 5) {
      const stars = document.createElement('span');
      stars.className = 'cat-stars';
      stars.textContent = '★'.repeat(l.nota);
      row.appendChild(stars);
    }

    listEl.appendChild(row);
  });

  box.classList.add('open');
  if (!silencioso) {
    atualizarDestaqueChMensal();
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function renderNerdStats() {
  if (!dadosGlobais || typeof Chart === 'undefined') return;
  const filtroAno = document.getElementById('statsAnoFiltro').value;
  const todosLidos = (dadosGlobais.livros || []).filter(l => l.status === 'lido');
  const lidos = filtroAno === 'todos' ? todosLidos : todosLidos.filter(l => l.aba === filtroAno);
  const escuro = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridColor = escuro ? 'rgba(255,255,255,0.08)' : '#efe7dc';
  const doughnutBorder = escuro ? '#211c19' : '#fdfaf5';
  Chart.defaults.font.family = "'Inter', sans-serif";
  Chart.defaults.color = escuro ? '#cfc4b8' : '#766c63';

  const cn = lidos.filter(l => l.nota >= 1 && l.nota <= 5);
  const nm = cn.length ? (cn.reduce((s,l) => s+l.nota, 0)/cn.length).toFixed(2).replace('.',',') + ' ★' : '—';
  const cp = lidos.filter(l => l.paginas > 0);
  const mp = cp.length ? formatarNumero(Math.round(cp.reduce((s,l) => s+l.paginas, 0)/cp.length)) + ' págs' : '—';
  const cr = lidos.filter(l => l.recomenda === 'Sim' || l.recomenda === 'Não');
  const pr = cr.length ? Math.round((cr.filter(l => l.recomenda === 'Sim').length/cr.length)*100) + '%' : '—';
  const cl = lidos.filter(l => l.releria === 'Sim' || l.releria === 'Não');
  const pl = cl.length ? Math.round((cl.filter(l => l.releria === 'Sim').length/cl.length)*100) + '%' : '—';
  document.getElementById('statsKpis').innerHTML = [
    [nm, 'Nota média', cn.length + ' avaliados'], [mp, 'Média por livro', filtroAno === 'todos' ? 'Físico & E-book' : escapeHtml(filtroAno)],
    [pr, 'Recomendaria', cr.length + ' com veredito'], [pl, 'Releria', lidos.filter(l => l.bibVida).length + ' na Bib. Vida']
  ].map(k => '<div class="kpi-card"><div class="kpi-val">' + k[0] + '</div><div class="kpi-lbl">' + k[1] + '</div><div class="kpi-sub">' + k[2] + '</div></div>').join('');

  destruirGrafico('chMensal');
  const mesesLabels = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const mesesCompletos = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  livrosPorMesStats = Array.from({ length: 12 }, () => []);
  let totalComData = 0;
  lidos.forEach(l => {
    const iso = brParaIso(l.termino);
    if (iso) {
      const mesIdx = parseInt(iso.substring(5, 7), 10) - 1;
      if (mesIdx >= 0 && mesIdx < 12) { livrosPorMesStats[mesIdx].push(l); totalComData++; }
    }
  });
  const contMes = livrosPorMesStats.map(arr => arr.length);
  const maxMes = Math.max.apply(null, contMes);

  if (filtroAnoStatsAtual !== filtroAno) {
    filtroAnoStatsAtual = filtroAno;
    mesSelecionadoStats = -1;
    fecharDrilldownMes(false);
  }

  const subMensal = document.getElementById('subMensal');
  if (subMensal) {
    subMensal.textContent = (filtroAno === 'todos'
      ? 'Sazonalidade histórica — total concluído por mês somando todos os anos (' + totalComData + ' livros com data de término)'
      : 'Livros concluídos mês a mês em ' + filtroAno + ' (' + totalComData + ' com data de término)') + ' • Clique em um mês para ver os livros';
  }
  graficosAtivos.chMensal = new Chart(document.getElementById('chMensal'), {
    type: 'bar',
    data: {
      labels: mesesLabels,
      datasets: [{
        label: 'Livros concluídos',
        data: contMes,
        backgroundColor: calcularCoresChMensal(contMes, maxMes, mesSelecionadoStats),
        borderRadius: 6
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      onHover: function(evt, els) {
        if (evt.native && evt.native.target) {
          evt.native.target.style.cursor = els.length ? 'pointer' : 'default';
        }
      },
      onClick: function(evt, els) {
        let hit = els;
        if (!hit.length && this.getElementsAtEventForMode) {
          hit = this.getElementsAtEventForMode(evt, 'index', { intersect: false }, true);
        }
        if (!hit.length) return;
        const idx = hit[0].index;
        if (idx === mesSelecionadoStats) {
          fecharDrilldownMes(true);
          return;
        }
        if (!livrosPorMesStats[idx] || !livrosPorMesStats[idx].length) {
          fecharDrilldownMes(true);
          showToast('Nenhum livro concluído em ' + mesesCompletos[idx] + '.');
          return;
        }
        abrirDrilldownMes(idx);
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: gridColor } }
      },
      plugins: { legend: { display: false } }
    }
  });

  if (mesSelecionadoStats >= 0 && livrosPorMesStats[mesSelecionadoStats] && livrosPorMesStats[mesSelecionadoStats].length) {
    abrirDrilldownMes(mesSelecionadoStats, true);
  } else {
    fecharDrilldownMes(false);
  }

  destruirGrafico('chAnos');
  const anosC = (dadosGlobais.abasLeitura || []).slice().reverse();
  graficosAtivos.chAnos = new Chart(document.getElementById('chAnos'), {
    type: 'bar',
    data: {
      labels: anosC.map(a => a === '2019 e anteriores' ? '≤ 2019' : a),
      datasets: [
        { label:'Físico', data: anosC.map(a => todosLidos.filter(l => l.aba === a && l.formato === 'Físico').length), backgroundColor:'#7d3832', borderRadius:4 },
        { label:'E-book', data: anosC.map(a => todosLidos.filter(l => l.aba === a && l.formato === 'E-book').length), backgroundColor:'#2e616b', borderRadius:4 },
        { label:'Audio', data: anosC.map(a => todosLidos.filter(l => l.aba === a && l.formato === 'Audio').length), backgroundColor:'#c9962b', borderRadius:4 }
      ]
    },
    options: { responsive:true, maintainAspectRatio:false, scales:{ x:{stacked:true,grid:{display:false}}, y:{stacked:true,beginAtZero:true,grid:{color:gridColor}} }, plugins:{legend:{position:'bottom'}} }
  });

  destruirGrafico('chFormatos');
  const ff = lidos.filter(l => l.formato === 'Físico').length, fe = lidos.filter(l => l.formato === 'E-book').length, fa = lidos.filter(l => l.formato === 'Audio').length;
  graficosAtivos.chFormatos = new Chart(document.getElementById('chFormatos'), {
    type: 'doughnut',
    data: { labels:['Físico ('+ff+')','E-book ('+fe+')','Audio ('+fa+')'], datasets:[{ data:[ff,fe,fa], backgroundColor:['#7d3832','#2e616b','#c9962b'], borderColor:doughnutBorder, borderWidth:3 }] },
    options: { responsive:true, maintainAspectRatio:false, cutout:'62%', plugins:{legend:{position:'bottom'}} }
  });

  destruirGrafico('chNotas');
  graficosAtivos.chNotas = new Chart(document.getElementById('chNotas'), {
    type: 'bar',
    data: { labels:['1 ★','2 ★','3 ★','4 ★','5 ★'], datasets:[{ data:[1,2,3,4,5].map(n => lidos.filter(l => l.nota === n).length), backgroundColor:['#c9a99e','#b88b5a','#8c5338','#b85d4b','#c9962b'], borderRadius:6 }] },
    options: { responsive:true, maintainAspectRatio:false, scales:{ x:{grid:{display:false}}, y:{beginAtZero:true,grid:{color:gridColor}} }, plugins:{legend:{display:false}} }
  });

  destruirGrafico('chPaises');
  const mP = {}; lidos.forEach(l => { if (l.nacionalidade && l.nacionalidade !== '?') mP[l.nacionalidade] = (mP[l.nacionalidade]||0) + 1; });
  const topP = Object.keys(mP).sort((a,b) => mP[b] - mP[a]).slice(0,10);
  graficosAtivos.chPaises = new Chart(document.getElementById('chPaises'), {
    type: 'bar',
    data: { labels: topP, datasets:[{ data: topP.map(k => mP[k]), backgroundColor:'#3d5a45', borderRadius:5 }] },
    options: { indexAxis:'y', responsive:true, maintainAspectRatio:false, scales:{ x:{beginAtZero:true,grid:{color:gridColor}}, y:{grid:{display:false}} }, plugins:{legend:{display:false}} }
  });

  destruirGrafico('chScatter');
  const ptsB = [], ptsN = [];
  lidos.filter(l => l.intEmocional > 0 && l.intIntelectual > 0).forEach(l => {
    const pt = { x: l.intEmocional + ((hashString(l.titulo)%10)-5)*0.03, y: l.intIntelectual + ((hashString(l.autor||l.titulo)%10)-5)*0.03, livro: l };
    (l.bibVida ? ptsB : ptsN).push(pt);
  });
  graficosAtivos.chScatter = new Chart(document.getElementById('chScatter'), {
    type: 'scatter',
    data: { datasets:[
      { label:'🏆 Bib. Vida', data:ptsB, backgroundColor:'#c9962b', borderColor:'#854d0e', borderWidth:1.5, pointRadius:7 },
      { label:'Demais', data:ptsN, backgroundColor:'rgba(184,93,75,0.72)', borderColor:'#7d3832', borderWidth:1, pointRadius:5 }
    ]},
    options: {
      responsive:true, maintainAspectRatio:false,
      onClick: function(e, els) { if (els.length) { const pt = this.data.datasets[els[0].datasetIndex].data[els[0].index]; if (pt && pt.livro) abrirModalLivro(pt.livro); } },
      scales:{ x:{min:0.5,max:10.5,title:{display:true,text:'Emocional'},grid:{color:gridColor}}, y:{min:0.5,max:10.5,title:{display:true,text:'Intelectual'},grid:{color:gridColor}} },
      plugins:{ legend:{position:'bottom'}, tooltip:{ callbacks:{ label: c => c.raw.livro.titulo + ' (Emo: ' + c.raw.livro.intEmocional + ' | Int: ' + c.raw.livro.intIntelectual + ')' } } }
    }
  });

  destruirGrafico('chPaginometro');
  graficosAtivos.chPaginometro = new Chart(document.getElementById('chPaginometro'), {
    type: 'bar',
    data: {
      labels: anosC.map(a => a === '2019 e anteriores' ? '≤ 2019' : a),
      datasets: [
        { type:'bar', label:'Páginas', data: anosC.map(a => todosLidos.filter(l => l.aba === a).reduce((s,l) => s+(l.paginas||0), 0)), backgroundColor:'rgba(184,93,75,0.78)', borderRadius:5, yAxisID:'y' },
        { type:'line', label:'Horas (Audio)', data: anosC.map(a => Math.round(todosLidos.filter(l => l.aba === a).reduce((s,l) => s+parseMinutosCliente(l.horas), 0)/60)), borderColor:'#2b3e57', backgroundColor:'#2b3e57', borderWidth:2.5, tension:0.3, yAxisID:'y1' }
      ]
    },
    options: { responsive:true, maintainAspectRatio:false, scales:{ x:{grid:{display:false}}, y:{beginAtZero:true,position:'left',grid:{color:gridColor}}, y1:{beginAtZero:true,position:'right',grid:{drawOnChartArea:false}} }, plugins:{legend:{position:'bottom'}} }
  });

  const hall = document.getElementById('statsHall'); hall.innerHTML = '';
  const mA = {}; lidos.forEach(l => { if (l.autor && l.autor !== '?') mA[l.autor] = (mA[l.autor]||0) + 1; });
  const topA = Object.keys(mA).sort((a,b) => mA[b] - mA[a]).slice(0,5);
  hall.innerHTML += '<div class="hall-card"><h4>✍️ Top 5 Autores</h4>' + (topA.map((a,i) => '<div class="hall-item"><strong>'+(i+1)+'. '+escapeHtml(a)+'</strong><span>'+mA[a]+' livros</span></div>').join('') || '<div class="hall-item"><span>Sem dados</span></div>') + '</div>';

  const cRec = document.createElement('div'); cRec.className = 'hall-card'; cRec.innerHTML = '<h4>🏛️ Recordes</h4>';
  const byP = lidos.filter(l => l.paginas > 0).sort((a,b) => b.paginas - a.paginas);
  const byA = lidos.filter(l => l.anoPublicacao >= 1000).sort((a,b) => a.anoPublicacao - b.anoPublicacao);
  [['Maior calhamaço', byP[0], byP[0] ? byP[0].paginas+'p' : ''], ['Mais curto', byP[byP.length-1], byP.length ? byP[byP.length-1].paginas+'p' : ''], ['Mais antigo', byA[0], byA[0] ? String(byA[0].anoPublicacao) : '']].forEach(it => {
    if (!it[1]) return;
    const r = document.createElement('div'); r.className = 'hall-item hall-clickable'; r.onclick = () => abrirModalLivro(it[1]);
    r.innerHTML = '<div><div style="font-size:10.5px;color:var(--muted);">' + it[0] + '</div><strong></strong></div><span>' + it[2] + '</span>';
    r.querySelector('strong').textContent = it[1].titulo; cRec.appendChild(r);
  });
  hall.appendChild(cRec);

  const cD = lidos.filter(l => l.dificuldade > 0);
  const dm = cD.length ? (cD.reduce((s,l) => s+l.dificuldade, 0)/cD.length).toFixed(1).replace('.',',') : '—';
  const rits = { Lento:0, Médio:0, Rápido:0 }; lidos.forEach(l => { if (rits[l.ritmo] !== undefined) rits[l.ritmo]++; });
  const cExp = document.createElement('div'); cExp.className = 'hall-card';
  cExp.innerHTML = '<h4>🧠 Experiência</h4>' +
    '<div class="hall-item"><strong>Dificuldade média</strong><span>'+dm+' / 10</span></div>' +
    '<div class="hall-item"><strong>Ritmo (L / M / R)</strong><span>'+rits.Lento+' / '+rits.Médio+' / '+rits.Rápido+'</span></div>' +
    '<div class="hall-item"><strong>Ainda pensa nele</strong><span>'+lidos.filter(l=>l.aindaPenso==='Sim').length+' livros</span></div>' +
    '<div class="hall-item"><strong>Quer conversar</strong><span>'+lidos.filter(l=>l.queroConversar==='Sim').length+' livros</span></div>';
  hall.appendChild(cExp);
}

/* ================= ESTÚDIO DE STORY (2027) ================= */
let storyAssetsCache = null, storyCapaImg = null, storyLivroAtual = null;
let storyNota = 5, storyFormato = 'fisico', storyVeredito = 'aprovado';

function carregarImgPromise(src) {
  return new Promise(res => { if (!src) { res(null); return; } const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
function sugerirMetodoCafe(l) {
  if (l.recomenda === 'Não' || (l.nota && l.nota <= 2)) return 'Café Frio';
  if (l.formato === 'Audio') return 'Cold Brew';
  if (l.dificuldade && l.dificuldade >= 8) return 'Café Turco';
  if (l.ritmo === 'Lento') return 'Prensa Francesa';
  if (l.ritmo === 'Rápido' && l.paginas && l.paginas <= 280) return 'Espresso';
  if (l.ritmo === 'Rápido') return 'AeroPress';
  if (l.anoPublicacao && l.anoPublicacao <= 1985) return 'Cafeteira Italiana (Moka)';
  if (l.dificuldade && l.dificuldade <= 4) return 'Pingado (Café com Leite)';
  return 'Coado (V60)';
}
async function abrirEstudioStory(livro, citacaoTexto, citacaoPagina) {
  if (!livro) return;
  storyLivroAtual = livro; storyCapaImg = null; fecharModal('bookModal');
  const selMet = document.getElementById('stMetodo');
  if (!selMet.options.length) METODOS_CAFE.forEach(m => { const o = document.createElement('option'); o.value = m.nome; o.textContent = m.nome; selMet.appendChild(o); });

  const daAba = (dadosGlobais.livros || []).filter(x => x.aba === livro.aba).sort((a,b) => a.linha - b.linha);
  const pos = daAba.findIndex(x => x.linha === livro.linha);
  document.getElementById('storySub').textContent = livro.titulo + (livro.autor ? ' — ' + livro.autor : '');
  document.getElementById('stLote').value = String(pos >= 0 ? pos + 1 : Math.max(1, (livro.linha||4)-3)).padStart(3,'0');
  setStoryNota(livro.nota >= 1 && livro.nota <= 5 ? livro.nota : 5, true);
  setStoryFormato(livro.formato === 'E-book' ? 'ebook' : (livro.formato === 'Audio' ? 'audio' : 'fisico'), true);
  setStoryVeredito(livro.recomenda === 'Não' ? 'reprovado' : 'aprovado', true);
  selMet.value = sugerirMetodoCafe(livro); aoTrocarMetodoStory(true);
  document.getElementById('stNotas').value = [livro.temaPrincipal, livro.keywords].filter(Boolean).join(' • ');

  const citsLivro = getCitacoesDoLivro(livro);
  const textoStory = citacaoTexto ? String(citacaoTexto) : (livro.oQueAmpliou || (citsLivro.length ? citsLivro[citsLivro.length - 1].citacao : ''));
  const pagStr = citacaoPagina ? (/^\d+$/.test(String(citacaoPagina).trim()) ? (' (p. ' + citacaoPagina + ')') : (' (' + citacaoPagina + ')')) : '';
  document.getElementById('stCitacao').value = textoStory;
  document.getElementById('stAssinatura').value = '— ' + livro.titulo + pagStr;
  document.getElementById('stCapaUrl').value = livro.capa || '';
  document.getElementById('stCapaStatus').textContent = '';

  abrirModal('modalStory');
  mostrarLoadingStory(true, 'Carregando fontes e camadas do Drive...');
  try { await Promise.all([document.fonts.load('700 64px Caudex'), document.fonts.load('400 40px Caudex'), document.fonts.load('italic 32px Caudex')]); } catch (e) {}

  if (!storyAssetsCache) {
    try {
      const res = await apiGet('story_assets');
      const mapa = {};
      await Promise.all(Object.keys(res.assets || {}).map(async k => { mapa[k] = await carregarImgPromise(res.assets[k]); }));
      storyAssetsCache = mapa;
    } catch (err) { showToast('❌ Erro ao ler Drive: ' + err.message); }
  }
  if (livro.capa) {
    mostrarLoadingStory(true, 'Baixando capa...');
    await carregarCapaServidorStory(livro.capa);
  }
  mostrarLoadingStory(false); renderStoryCanvas();
}
function mostrarLoadingStory(abrir, txt) {
  document.getElementById('storyLoading').classList.toggle('open', abrir);
  if (txt) document.getElementById('storyLoadTxt').textContent = txt;
}
async function carregarCapaServidorStory(url) {
  try {
    const dataUrl = await apiGet('img_base64', { url: url });
    storyCapaImg = dataUrl ? await carregarImgPromise(dataUrl) : null;
    document.getElementById('stCapaStatus').textContent = storyCapaImg ? '✓ capa pronta' : 'bloqueada — suba abaixo';
  } catch (e) { document.getElementById('stCapaStatus').textContent = 'erro — suba abaixo'; }
}
async function carregarCapaUrlStory() {
  const u = document.getElementById('stCapaUrl').value.trim(); if (!u) return;
  document.getElementById('stCapaStatus').textContent = 'baixando...';
  await carregarCapaServidorStory(u); renderStoryCanvas();
}
function aoSubirCapaStory(ev) {
  const f = ev.target.files && ev.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = async e => { storyCapaImg = await carregarImgPromise(e.target.result); document.getElementById('stCapaStatus').textContent = '✓ imagem local'; renderStoryCanvas(); };
  r.readAsDataURL(f);
}
function setStoryNota(n, s) { storyNota = Number(n); document.querySelectorAll('[data-stnota]').forEach(b => b.classList.toggle('active', Number(b.getAttribute('data-stnota')) === storyNota)); if (!s) renderStoryCanvas(); }
function setStoryFormato(f, s) { storyFormato = f; document.querySelectorAll('[data-stfmt]').forEach(b => b.classList.toggle('active', b.getAttribute('data-stfmt') === f)); if (!s) renderStoryCanvas(); }
function setStoryVeredito(v, s) { storyVeredito = v; document.querySelectorAll('[data-stver]').forEach(b => b.classList.toggle('active', b.getAttribute('data-stver') === v)); if (!s) renderStoryCanvas(); }
function aoTrocarMetodoStory(s) {
  const met = METODOS_CAFE.find(m => m.nome === document.getElementById('stMetodo').value) || METODOS_CAFE[0];
  document.getElementById('stMetodoPerfil').innerHTML = '<strong>Perfil (só para você):</strong> ' + met.perfil;
  document.getElementById('stMetodoFrase').value = met.frase;
  if (!s) renderStoryCanvas();
}

function desenharRetArred(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x+r, y); ctx.arcTo(x+w, y, x+w, y+h, r); ctx.arcTo(x+w, y+h, x, y+h, r); ctx.arcTo(x, y+h, x, y, r); ctx.arcTo(x, y, x+w, y, r); ctx.closePath();
}
function desenharImgProp(ctx, img, cx, cy, maxD) {
  if (!img || !img.width) return;
  const e = Math.min(maxD/img.width, maxD/img.height);
  ctx.drawImage(img, cx - img.width*e/2, cy - img.height*e/2, img.width*e, img.height*e);
}
function desenharGrao(ctx, cx, cy, rx, ry, torrado) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(20 * Math.PI / 180);
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI*2);
  if (torrado) { ctx.fillStyle = STORY_LAYOUT.corTexto; ctx.fill(); } else { ctx.strokeStyle = STORY_LAYOUT.corTexto; ctx.lineWidth = 2.6; ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(0, -ry+2); ctx.bezierCurveTo(-rx*0.42, -ry*0.3, rx*0.42, ry*0.3, 0, ry-2);
  ctx.strokeStyle = torrado ? '#efe4d5' : STORY_LAYOUT.corTexto; ctx.lineWidth = torrado ? 2.6 : 2.1; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}
function quebrarLinhas(ctx, txt, maxW) {
  const linhas = [];
  String(txt||'').split(/\n/).forEach(p => {
    const w = p.trim().split(/\s+/).filter(Boolean); if (!w.length) return;
    let a = w[0];
    for (let i = 1; i < w.length; i++) { if (ctx.measureText(a+' '+w[i]).width <= maxW) a += ' '+w[i]; else { linhas.push(a); a = w[i]; } }
    linhas.push(a);
  });
  return linhas;
}

function renderStoryCanvas() {
  const canvas = document.getElementById('storyCanvas'); if (!canvas) return;
  const ctx = canvas.getContext('2d'), L = STORY_LAYOUT, A = storyAssetsCache || {};
  ctx.clearRect(0, 0, L.W, L.H);
  if (A.fundo) ctx.drawImage(A.fundo, 0, 0, L.W, L.H); else { ctx.fillStyle = '#efe5d6'; ctx.fillRect(0, 0, L.W, L.H); }

  ctx.save(); ctx.translate(L.capa.cx, L.capa.cy); ctx.rotate(L.capa.anguloDeg * Math.PI / 180);
  ctx.save(); ctx.shadowColor = 'rgba(42,26,15,0.28)'; ctx.shadowBlur = 32; ctx.shadowOffsetX = 12; ctx.shadowOffsetY = 18;
  desenharRetArred(ctx, -L.capa.w/2, -L.capa.h/2, L.capa.w, L.capa.h, L.capa.rad); ctx.fillStyle = '#d9ccb9'; ctx.fill(); ctx.restore();
  desenharRetArred(ctx, -L.capa.w/2, -L.capa.h/2, L.capa.w, L.capa.h, L.capa.rad); ctx.clip();
  if (storyCapaImg) {
    const ir = storyCapaImg.width/storyCapaImg.height, br = L.capa.w/L.capa.h;
    const dw = ir > br ? L.capa.h*ir : L.capa.w, dh = ir > br ? L.capa.h : L.capa.w/ir;
    ctx.drawImage(storyCapaImg, -dw/2, -dh/2, dw, dh);
  } else {
    ctx.fillStyle = '#7d3832'; ctx.fillRect(-L.capa.w/2, -L.capa.h/2, L.capa.w, L.capa.h);
    ctx.fillStyle = '#fdfaf5'; ctx.font = '700 42px Caudex, serif'; ctx.textAlign = 'center';
    quebrarLinhas(ctx, storyLivroAtual ? storyLivroAtual.titulo : '', L.capa.w-60).slice(0,5).forEach((ln,i) => ctx.fillText(ln, 0, -40+i*54));
  }
  ctx.restore();
  if (A.flor) ctx.drawImage(A.flor, 0, 0, L.W, L.H);

  ctx.save(); ctx.translate(L.lote.cx, L.lote.cy); ctx.rotate(L.lote.anguloDeg * Math.PI / 180);
  ctx.fillStyle = L.corTexto; ctx.font = '700 ' + L.lote.fontSize + 'px Caudex, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(document.getElementById('stLote').value.trim() || '001', 0, 0); ctx.restore();

  for (let i = 0; i < 5; i++) desenharGrao(ctx, L.graos.startX + i*L.graos.espacamento, L.graos.y, L.graos.rx, L.graos.ry, i < storyNota);
  desenharImgProp(ctx, A[storyFormato], L.seloTipo.cx, L.seloTipo.cy, L.seloTipo.maxDim);

  ctx.save(); ctx.fillStyle = L.corTexto; ctx.font = 'italic 400 ' + L.textoTipo.fontSize + 'px Caudex, serif'; ctx.textAlign = 'left';
  ctx.fillText(storyFormato === 'ebook' ? 'E-book' : (storyFormato === 'audio' ? 'Audiobook' : 'Livro físico'), L.textoTipo.x, L.textoTipo.y);

  const mNome = document.getElementById('stMetodo').value || '';
  let fM = L.metodoNome.fontSize; ctx.font = '700 ' + fM + 'px Caudex, serif';
  while (fM > 25 && ctx.measureText(mNome).width > L.metodoNome.maxW) { fM -= 2; ctx.font = '700 ' + fM + 'px Caudex, serif'; }
  ctx.fillText(mNome, L.metodoNome.x, L.metodoNome.y);
  ctx.font = 'italic 400 ' + L.metodoFrase.fontSize + 'px Caudex, serif';
  quebrarLinhas(ctx, document.getElementById('stMetodoFrase').value, L.metodoFrase.maxW).slice(0,3).forEach((ln,i) => ctx.fillText(ln, L.metodoFrase.x, L.metodoFrase.y + i*L.metodoFrase.lineH));

  ctx.font = 'italic 400 ' + L.notas.fontSize + 'px Caudex, serif';
  quebrarLinhas(ctx, document.getElementById('stNotas').value, L.notas.maxW).slice(0,4).forEach((ln,i) => ctx.fillText(ln, L.notas.x, L.notas.y + i*L.notas.lineH));
  ctx.restore();

  const cit = document.getElementById('stCitacao').value.trim(), ass = document.getElementById('stAssinatura').value.trim();
  if (cit) {
    ctx.save(); ctx.translate(L.citacao.x, L.citacao.y); ctx.rotate(L.citacao.anguloDeg * Math.PI / 180);
    ctx.fillStyle = L.corTexto; ctx.font = 'italic 400 ' + L.citacao.fontSize + 'px Caudex, serif'; ctx.textAlign = 'left';
    const lns = quebrarLinhas(ctx, cit, L.citacao.maxW).slice(0,7);
    lns.forEach((ln,i) => ctx.fillText(ln, 0, i*L.citacao.lineH));
    if (ass) { ctx.fillStyle = L.corTextoSuave; ctx.font = 'italic 400 ' + L.citacao.assFontSize + 'px Caudex, serif'; ctx.fillText(ass, 0, lns.length*L.citacao.lineH + 26); }
    ctx.restore();
  }

  if (A[storyVeredito]) {
    ctx.save(); ctx.translate(L.seloBarista.cx, L.seloBarista.cy); ctx.rotate(L.seloBarista.anguloDeg * Math.PI / 180);
    desenharImgProp(ctx, A[storyVeredito], 0, 0, L.seloBarista.maxDim); ctx.restore();
  }
}

function getNomeArquivoStory() {
  const lote = (document.getElementById('stLote').value.trim() || '001').replace(/[^a-zA-Z0-9_-]/g, '');
  const slug = storyLivroAtual ? normalizar(storyLivroAtual.titulo).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,32) : 'livro';
  return 'story-lote-' + lote + '-' + slug + '.png';
}
function baixarStoryPng() {
  const c = document.getElementById('storyCanvas'); if (!c) return;
  const a = document.createElement('a'); a.download = getNomeArquivoStory(); a.href = c.toDataURL('image/png');
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  showToast('📸 Story baixado em 1080×1920!');
}
function compartilharStoryPng() {
  const c = document.getElementById('storyCanvas'); if (!c) return;
  c.toBlob(async blob => {
    if (!blob) return;
    const file = new File([blob], getNomeArquivoStory(), { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Biblioteca da Vida' }); } catch (e) {}
    } else {
      baixarStoryPng();
    }
  }, 'image/png');
}

/* ================= PROGRESSO DE LEITURA ================= */
let progLivroAtual = null;
let progModoAtual = 'paginas';

function formatarMinutosHHMM(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

function calcularDiasLendo(inicioBr) {
  const iso = brParaIso(inicioBr);
  if (!iso) return '';
  const dIni = new Date(iso + 'T12:00:00');
  const dHoje = new Date(); dHoje.setHours(12, 0, 0, 0);
  const diff = Math.round((dHoje - dIni) / 86400000);
  if (diff <= 0) return 'Começou hoje';
  if (diff === 1) return 'Há 1 dia';
  return 'Há ' + diff + ' dias';
}

function calcularProgressoLivro(l) {
  const bruto = String(l.progresso || '').trim();
  const totalPags = Number(l.paginas) || 0;
  const totalMin = parseMinutosCliente(l.horas);
  const isAudio = l.formato === 'Audio';

  let pct = 0, labelPrincipal = 'Ainda não iniciado', labelRestante = '';
  let modo = isAudio ? (totalMin > 0 ? 'audio' : 'pct') : (totalPags > 0 ? 'paginas' : 'pct');
  let valor = 0;

  if (!bruto) {
    if (isAudio && totalMin > 0) labelPrincipal = '00:00 de ' + formatarMinutosHHMM(totalMin);
    else if (!isAudio && totalPags > 0) labelPrincipal = 'Pág. 0 de ' + totalPags;
    else labelPrincipal = '0% concluído';
    return { pct: 0, labelPrincipal, labelRestante, modo, valor: 0, totalPags, totalMin };
  }

  if (bruto.endsWith('%')) {
    modo = 'pct';
    valor = Math.min(100, Math.max(0, parseFloat(bruto.replace(',', '.')) || 0));
    pct = Math.round(valor);
    labelPrincipal = pct + '% concluído';
    if (!isAudio && totalPags > 0) labelRestante = '~pág. ' + Math.round((pct / 100) * totalPags) + ' de ' + totalPags;
    else if (isAudio && totalMin > 0) labelRestante = '~' + formatarMinutosHHMM(Math.round((pct / 100) * totalMin)) + ' de ' + formatarMinutosHHMM(totalMin);
  } else if (/^\d{1,3}:\d{2}/.test(bruto)) {
    modo = 'audio';
    valor = parseMinutosCliente(bruto);
    if (totalMin > 0) {
      pct = Math.min(100, Math.round((valor / totalMin) * 100));
      labelPrincipal = formatarMinutosHHMM(valor) + ' de ' + formatarMinutosHHMM(totalMin);
      const faltam = Math.max(0, totalMin - valor);
      labelRestante = faltam > 0 ? 'Faltam ' + formatarMinutosHHMM(faltam) : 'Finalizado!';
    } else labelPrincipal = formatarMinutosHHMM(valor) + ' ouvidos';
  } else {
    modo = 'paginas';
    valor = Math.max(0, parseInt(bruto, 10) || 0);
    if (totalPags > 0) {
      pct = Math.min(100, Math.round((valor / totalPags) * 100));
      labelPrincipal = 'Pág. ' + valor + ' de ' + totalPags;
      const faltam = Math.max(0, totalPags - valor);
      labelRestante = faltam > 0 ? 'Faltam ' + faltam + ' págs' : 'Última página!';
    } else labelPrincipal = 'Pág. ' + valor;
  }

  return { pct, labelPrincipal, labelRestante, modo, valor, totalPags, totalMin };
}

function renderLendoAgora() {
  const wrap = document.getElementById('readingNowWrap');
  const grid = document.getElementById('rnGrid');
  if (!wrap || !grid || !dadosGlobais) return;

  const lendo = (dadosGlobais.livros || []).filter(l => l.status === 'lendo');
  document.getElementById('rnCount').textContent = lendo.length + (lendo.length === 1 ? ' livro' : ' livros');

  if (!lendo.length) {
    wrap.classList.remove('open'); wrap.style.display = 'none';
    return;
  }

  wrap.classList.add('open');
  if (!statsAberto) wrap.style.display = 'block';
  grid.innerHTML = '';

  lendo.forEach(l => {
    const st = calcularEstiloLombada(l);
    const info = calcularProgressoLivro(l);
    const dias = calcularDiasLendo(l.inicio);
    const card = document.createElement('div');
    card.className = 'rn-card';

    const capaHtml = l.capa
      ? '<img class="rn-cover" src="' + l.capa + '" alt="Capa">'
      : '<div class="rn-cover-fallback" style="background:' + st.cor.bg + ';"></div>';

    card.innerHTML = capaHtml +
      '<div class="rn-body">' +
        '<div><div class="rn-book-title"></div><div class="rn-meta"></div></div>' +
        '<div class="rn-prog-block">' +
          '<div class="rn-prog-labels"><span class="rn-prog-main"></span><span class="rn-prog-pct">' + info.pct + '%</span></div>' +
          '<div class="rn-bar-track"><div class="rn-bar-fill" style="width:' + info.pct + '%;"></div></div>' +
        '</div>' +
        '<div class="rn-actions">' +
          '<button type="button" class="rn-btn rn-btn-accent">📈 Atualizar</button>' +
          '<button type="button" class="rn-btn">✅ Concluir</button>' +
        '</div>' +
      '</div>';

    const coverEl = card.firstChild;
    if (!l.capa) coverEl.textContent = l.titulo;
    coverEl.onclick = () => abrirModalLivro(l);

    const titleEl = card.querySelector('.rn-book-title');
    titleEl.textContent = l.titulo; titleEl.onclick = () => abrirModalLivro(l);

    card.querySelector('.rn-meta').textContent = [l.autor, l.formato, dias].filter(Boolean).join(' • ');
    card.querySelector('.rn-prog-main').textContent = info.labelPrincipal;

    const btns = card.querySelectorAll('.rn-btn');
    btns[0].onclick = () => abrirModalProgresso(l);
    btns[1].onclick = () => { livroAberto = l; abrirModalConcluir(); };
    grid.appendChild(card);
  });
}

function abrirModalProgresso(livro) {
  if (!livro) return;
  progLivroAtual = livro; fecharModal('bookModal');
  document.getElementById('progTitulo').textContent = livro.titulo;
  document.getElementById('progSub').textContent = [livro.autor, livro.formato, calcularDiasLendo(livro.inicio)].filter(Boolean).join(' • ');

  const info = calcularProgressoLivro(livro);
  const isAudio = livro.formato === 'Audio';
  document.querySelector('[data-pmode="paginas"]').style.display = isAudio ? 'none' : 'block';
  document.querySelector('[data-pmode="audio"]').style.display = isAudio ? 'block' : 'none';

  setModoProgresso(info.modo, info.valor);
  abrirModal('modalProgresso');
}

function setModoProgresso(modo, valorInicial) {
  progModoAtual = modo;
  document.querySelectorAll('[data-pmode]').forEach(b => b.classList.toggle('active', b.getAttribute('data-pmode') === modo));

  const l = progLivroAtual, totalPags = Number(l.paginas) || 0, totalMin = parseMinutosCliente(l.horas);
  const slider = document.getElementById('progSlider'), input = document.getElementById('progInputVal');
  const unit = document.getElementById('progInputUnit'), qRow = document.getElementById('progQuickRow');

  if (modo === 'paginas') {
    slider.max = totalPags > 0 ? totalPags : 500;
    const v = (typeof valorInicial === 'number') ? valorInicial : Math.round((Number(slider.value || 0) / Number(slider.max || 100)) * slider.max);
    slider.value = Math.min(slider.max, Math.max(0, v));
    input.value = slider.value; input.placeholder = 'Ex: 145';
    unit.textContent = totalPags > 0 ? '/ ' + totalPags + ' págs' : 'págs';
    qRow.innerHTML = [5, 10, 25, 50].map(n => '<button type="button" class="quick-inc-btn" onclick="incrementarProg(' + n + ')">+' + n + ' p</button>').join('');
  } else if (modo === 'audio') {
    slider.max = totalMin > 0 ? totalMin : 600;
    const v = (typeof valorInicial === 'number') ? valorInicial : 0;
    slider.value = Math.min(slider.max, Math.max(0, v));
    input.value = formatarMinutosHHMM(slider.value); input.placeholder = 'HH:MM';
    unit.textContent = totalMin > 0 ? '/ ' + formatarMinutosHHMM(totalMin) : 'HH:MM';
    qRow.innerHTML = [[15,'+15m'],[30,'+30m'],[60,'+1h'],[120,'+2h']].map(p => '<button type="button" class="quick-inc-btn" onclick="incrementarProg(' + p[0] + ')">' + p[1] + '</button>').join('');
  } else {
    slider.max = 100;
    const v = (typeof valorInicial === 'number') ? Math.round(valorInicial) : 0;
    slider.value = Math.min(100, Math.max(0, v));
    input.value = slider.value; input.placeholder = '0 a 100'; unit.textContent = '%';
    qRow.innerHTML = [5, 10, 20, 25].map(n => '<button type="button" class="quick-inc-btn" onclick="incrementarProg(' + n + ')">+' + n + '%</button>').join('');
  }
  atualizarPreviewModalProg();
}

function aoArrastarSliderProg() {
  const s = document.getElementById('progSlider');
  document.getElementById('progInputVal').value = progModoAtual === 'audio' ? formatarMinutosHHMM(Number(s.value)) : s.value;
  atualizarPreviewModalProg();
}
function aoDigitarProg() {
  const raw = document.getElementById('progInputVal').value.trim(), s = document.getElementById('progSlider');
  s.value = progModoAtual === 'audio' ? Math.min(Number(s.max), parseMinutosCliente(raw)) : Math.min(Number(s.max), Math.max(0, parseInt(raw, 10) || 0));
  atualizarPreviewModalProg();
}
function incrementarProg(delta) {
  const s = document.getElementById('progSlider');
  s.value = Math.min(Number(s.max), Number(s.value) + delta);
  aoArrastarSliderProg();
}
function montarStringProgressoAtual() {
  const raw = document.getElementById('progInputVal').value.trim();
  if (progModoAtual === 'pct') return Math.min(100, Math.max(0, parseInt(raw, 10) || 0)) + '%';
  if (progModoAtual === 'audio') return /^\d{1,3}:\d{2}/.test(raw) ? raw : formatarMinutosHHMM(Number(document.getElementById('progSlider').value));
  return String(Math.max(0, parseInt(raw, 10) || 0));
}
function atualizarPreviewModalProg() {
  if (!progLivroAtual) return;
  const info = calcularProgressoLivro(Object.assign({}, progLivroAtual, { progresso: montarStringProgressoAtual() }));
  document.getElementById('progBigPct').textContent = info.pct + '%';
  document.getElementById('progBigSub').textContent = [info.labelPrincipal, info.labelRestante].filter(Boolean).join(' • ');
  document.getElementById('progModalBar').style.width = info.pct + '%';
  const terminou = info.pct >= 100;
  document.getElementById('progFinishBanner').classList.toggle('open', terminou);
  document.getElementById('btnProgConcluir').style.display = terminou ? 'inline-flex' : 'none';
}
async function salvarProgressoV3(concluirDepois) {
  if (!progLivroAtual) return;
  const valorFinal = montarStringProgressoAtual(), l = progLivroAtual;
  l.progresso = valorFinal;
  renderLendoAgora();
  try { localStorage.setItem(STORAGE_CACHE, JSON.stringify(dadosGlobais)); } catch (e) {}
  fecharModal('modalProgresso');
  if (concluirDepois) { livroAberto = l; abrirModalConcluir(); }
  else showToast('📈 Progresso salvo (' + valorFinal + ')!');
  try { await apiPost('salvar_progresso', { anoAba: l.aba, linha: l.linha, progresso: valorFinal }); }
  catch (err) { showToast('❌ Erro ao sincronizar progresso: ' + err.message); }
}
function salvarProgEConcluir() { salvarProgressoV3(true); }

/* ================= APIs EXTERNAS & MODAIS ================= */
async function consultarNacionalidadeAutor(autorBruto) {
  if (!autorBruto) return { valor:'', origem:'' };
  const primeiro = autorBruto.split(/,| e | & /i)[0].trim();
  const local = mapaAutores[autorBruto.toLowerCase()] || mapaAutores[primeiro.toLowerCase()];
  if (local) return { valor: local, origem: '✓ da biblioteca' };
  try {
    let b = await fetch('https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' + encodeURIComponent(primeiro) + '&language=pt&uselang=pt&type=item&limit=5&format=json&origin=*').then(r => r.json());
    let res = b.search || [];
    if (!res.length) { b = await fetch('https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' + encodeURIComponent(primeiro) + '&language=en&uselang=en&type=item&limit=5&format=json&origin=*').then(r => r.json()); res = b.search || []; }
    if (!res.length) return { valor:'', origem:'' };
    const entJ = await fetch('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + res.map(x => x.id).join('|') + '&props=claims&format=json&origin=*').then(r => r.json());
    const ents = entJ.entities || {};
    for (let i = 0; i < res.length; i++) {
      const e = ents[res[i].id]; if (!e || !e.claims) continue;
      if (!(e.claims.P31 || []).some(c => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value.id === 'Q5')) continue;
      const p27 = e.claims.P27 && e.claims.P27[0] && e.claims.P27[0].mainsnak && e.claims.P27[0].mainsnak.datavalue;
      if (p27 && GENTILICOS[p27.value.id]) return { valor: GENTILICOS[p27.value.id], origem: '✓ Wikidata' };
    }
  } catch (e) {}
  return { valor:'', origem:'' };
}
async function buscarCapasWeb(titulo, autor) {
  const q = [titulo, autor].filter(Boolean).join(' ').trim();
  if (!q) return [];
  const capas = [];
  const addCapas = lista => (lista || []).forEach(item => {
    if (item && item.capa && !capas.includes(item.capa)) capas.push(item.capa);
  });

  const [apR, gbPtR, olR] = await Promise.allSettled([
    consultarAppleBooks(q, ''),
    consultarGoogleBooks(q, 6, true),
    consultarOpenLibrary(q, 5, false)
  ]);

  if (apR.status === 'fulfilled') addCapas(apR.value);
  if (gbPtR.status === 'fulfilled') addCapas(gbPtR.value);
  if (olR.status === 'fulfilled') addCapas(olR.value);

  if (capas.length < 3) {
    const gbAll = await consultarGoogleBooks(q, 6, false);
    addCapas(gbAll);
  }
  return capas.slice(0, 12);
}

/* ================= ATALHOS "ONDE LER" (MEC LIVROS, BIBLION, LOJAS) ================= */
const cacheMecLivros = {};

function montarSlugMercadoLivre(texto) {
  return normalizar(texto)
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function copiarTextoSeguro(texto) {
  if (!texto) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).catch(() => {});
    return;
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  } catch (e) {}
}

async function verificarMecComCache(titulo, autor) {
  const chave = normalizar(titulo) + '|' + normalizar(autor);
  const urlBusca = 'https://meclivros.mec.gov.br/search?search=' + encodeURIComponent(String(titulo || '').trim());
  if (!normalizar(titulo)) return { encontrado: false, verificado: false, url: urlBusca };
  if (cacheMecLivros[chave]) return cacheMecLivros[chave];
  try {
    const res = await apiGet('verificar_mec', { titulo: titulo, autor: autor || '' });
    if (res && typeof res === 'object') {
      cacheMecLivros[chave] = res;
      return res;
    }
  } catch (e) {}
  return { encontrado: false, verificado: false, url: urlBusca };
}

function preencherBlocoOndeLer(container, titulo, autor, compacto) {
  const titLimpo = String(titulo || '').trim();
  const autLimpo = String(autor || '').trim();
  const buscaCompleta = [titLimpo, autLimpo].filter(Boolean).join(' ').trim();
  if (!container || !titLimpo) return;

  container.innerHTML = '';

  const lbl = document.createElement('div');
  lbl.className = 'onde-ler-title';
  lbl.textContent = compacto ? 'Onde ler / encontrar' : '🔍 Onde ler ou encontrar';
  container.appendChild(lbl);

  const row = document.createElement('div');
  row.className = 'onde-ler-row';

  const criarLink = (texto, href, titleTxt) => {
    const a = document.createElement('a');
    a.className = 'onde-btn';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.href = href;
    a.textContent = texto;
    if (titleTxt) a.title = titleTxt;
    return a;
  };

  const urlBuscaMec = 'https://meclivros.mec.gov.br/search?search=' + encodeURIComponent(titLimpo);
  const btnMec = criarLink('🏛️ MEC Livros…', urlBuscaMec, 'Verificando catálogo do MEC Livros...');
  row.appendChild(btnMec);

  const btnBiblion = criarLink(
    '📖 BibliON',
    'https://biblion.arvore.com.br/biblioteca/busca/' + encodeURIComponent(titLimpo),
    'Pesquisar na nova BibliON (Árvore) — requer login'
  );
  btnBiblion.addEventListener('click', () => {
    copiarTextoSeguro(titLimpo);
    showToast('📖 Abrindo BibliON (título copiado, caso peça login)');
  });
  row.appendChild(btnBiblion);

  row.appendChild(criarLink(
    '🛒 Amazon',
    'https://www.amazon.com.br/s?k=' + encodeURIComponent(buscaCompleta) + '&i=stripbooks',
    'Pesquisar na Amazon Brasil'
  ));

  const slugMl = montarSlugMercadoLivre(buscaCompleta);
  row.appendChild(criarLink(
    '🛍️ Mercado Livre',
    'https://lista.mercadolivre.com.br/livros/' + encodeURIComponent(slugMl),
    'Pesquisar no Mercado Livre'
  ));

  container.appendChild(row);

  verificarMecComCache(titLimpo, autLimpo).then(res => {
    if (!btnMec.isConnected) return;
    if (res && res.encontrado && res.url) {
      btnMec.href = res.url;
      btnMec.classList.add('onde-btn-mec-ok');
      btnMec.textContent = '✅ MEC Livros';
      btnMec.title = 'Disponível no MEC Livros: ' + (res.tituloMec || titLimpo);
    } else {
      btnMec.href = (res && res.url) ? res.url : urlBuscaMec;
      btnMec.textContent = '🏛️ MEC Livros';
      btnMec.title = (res && res.verificado)
        ? 'Não encontrado automaticamente — clique para pesquisar no MEC Livros'
        : 'Pesquisar no MEC Livros';
    }
  });
}

function abrirModal(id) { document.getElementById(id).classList.add('open'); }
function fecharModal(id) {
  if (id === 'modalNovo') pararScannerIsbn();
  document.getElementById(id).classList.remove('open');
}
function fecharSeFora(e, id) { if (e.target.id === id) fecharModal(id); }

/* ================= BARISTA IA (GEMINI 3.5 FLASH-LITE) ================= */
let modoBaristaIA = 'vibe';

function setAbaSorteador(aba) {
  document.getElementById('sortTab-rapido').classList.toggle('active', aba === 'rapido');
  document.getElementById('sortTab-ia').classList.toggle('active', aba === 'ia');
  document.getElementById('sortPanelRapido').style.display = aba === 'rapido' ? 'block' : 'none';
  document.getElementById('sortPanelIA').style.display = aba === 'ia' ? 'block' : 'none';
}

function setModoBaristaIA(m) {
  modoBaristaIA = m;
  document.querySelectorAll('[data-iamodo]').forEach(b => b.classList.toggle('active', b.getAttribute('data-iamodo') === m));
}

async function pedirSugestaoBaristaIA() {
  if (!dadosGlobais) return;
  const btn = document.getElementById('btnPedirBarista');
  const perfilBox = document.getElementById('iaPerfilBox');
  const listEl = document.getElementById('iaResultados');

  const lidos = (dadosGlobais.livros || [])
    .filter(l => l.status === 'lido')
    .slice()
    .sort((a, b) => (brParaIso(b.termino) || '').localeCompare(brParaIso(a.termino) || ''))
    .slice(0, 15)
    .map(l => ({ titulo: l.titulo, autor: l.autor, nota: l.nota || '', formato: l.formato, ritmo: l.ritmo || '', tema: l.temaPrincipal || '' }));

  const pesoPrio = p => { const s = normalizarPrioridade(p); return s === 'alta' ? 0 : (s === 'media' ? 1 : 2); };
  const pendentesRaw = (dadosGlobais.livros || [])
    .filter(l => l.status === 'pendente')
    .slice()
    .sort((a, b) => pesoPrio(a.prioridade) - pesoPrio(b.prioridade));

  if (modoBaristaIA !== 'descoberta' && !pendentesRaw.length) {
    showToast('Sua fila de pendentes está vazia! Teste o modo "Fora da estante".');
    return;
  }

  const pendentesPayload = pendentesRaw.slice(0, 60).map(l => ({
    titulo: l.titulo, autor: l.autor, prioridade: l.prioridade || 'Média',
    formato: l.formato, paginas: l.paginas || '', ano: l.anoPublicacao || ''
  }));

  btn.disabled = true; btn.textContent = '☕ Barista analisando sua estante...';
  perfilBox.style.display = 'none';
  listEl.innerHTML = '';

  try {
    const titulosExcluir = modoBaristaIA === 'descoberta'
      ? (dadosGlobais.livros || []).map(l => l.titulo).filter(Boolean).join('; ')
      : '';

    const res = await apiPost('curador_ia', {
      modo: modoBaristaIA,
      lidosRecentes: lidos,
      pendentes: modoBaristaIA === 'descoberta' ? [] : pendentesPayload,
      excluir: titulosExcluir
    });

    if (res.resumoPerfil) {
      perfilBox.textContent = '☕ ' + res.resumoPerfil;
      perfilBox.style.display = 'block';
    }

    let sugs = res.sugestoes || [];
    if (modoBaristaIA === 'descoberta') {
      const acervoNorm = new Set((dadosGlobais.livros || []).map(l => normalizar(l.titulo)));
      sugs = sugs.filter(s => !acervoNorm.has(normalizar(s.titulo))).slice(0, 3);
    } else {
      sugs = sugs.slice(0, 3);
    }

    if (!sugs.length) {
      listEl.innerHTML = '<div style="text-align:center; color:var(--muted); padding:18px;">O Barista não retornou sugestões novas. Tente novamente.</div>';
      return;
    }

    sugs.forEach(s => {
      const card = document.createElement('div');
      card.className = 'ai-rec-card';
      const matchPend = pendentesRaw.find(p => normalizar(p.titulo) === normalizar(s.titulo));
      const badge = matchPend ? '<span class="tag tag-pend">Na sua fila</span>' : '<span class="tag tag-bib">✨ Descoberta</span>';

      card.innerHTML =
        '<div class="ai-rec-top"><div class="ai-rec-title"></div>' + badge + '</div>' +
        '<div class="ai-rec-author"></div>' +
        '<div class="ai-rec-reason"></div>' +
        '<div class="ai-rec-actions"></div>';

      card.querySelector('.ai-rec-title').textContent = s.titulo || 'Sem título';
      card.querySelector('.ai-rec-author').textContent = s.autor || '';
      card.querySelector('.ai-rec-reason').textContent = s.motivo || '';

      const act = card.querySelector('.ai-rec-actions');
      if (matchPend) {
        const bIni = document.createElement('button');
        bIni.type = 'button'; bIni.className = 'btn-pill btn-pill-green';
        bIni.style.cssText = 'padding:6px 12px; font-size:12px;';
        bIni.textContent = '📖 Começar este livro';
        bIni.onclick = () => { fecharModal('modalSorteador'); abrirModalIniciar(matchPend, ''); };
        act.appendChild(bIni);
      } else {
        const bAdd = document.createElement('button');
        bAdd.type = 'button'; bAdd.className = 'btn-pill';
        bAdd.style.cssText = 'padding:6px 12px; font-size:12px;';
        bAdd.textContent = '➕ Buscar p/ adicionar';
        bAdd.onclick = () => {
          fecharModal('modalSorteador');
          abrirModalNovo();
          document.getElementById('novoBuscaCampo').value = [s.titulo, s.autor].filter(Boolean).join(' ');
          buscarLivroNovoWeb();
        };
        act.appendChild(bAdd);

        const ondeEl = document.createElement('div');
        ondeEl.className = 'onde-ler-compact';
        preencherBlocoOndeLer(ondeEl, s.titulo || '', s.autor || '', true);
        card.appendChild(ondeEl);
      }
      listEl.appendChild(card);
    });
  } catch (err) {
    showToast('❌ ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '✨ Pedir Nova Sugestão';
  }
}

/* ================= ATLAS 3D, LINHA DO TEMPO E BIBLIOTECA DA VIDA ================= */
const PAISES_INFO = {
  '004': { nome: 'Afeganistão', bandeira: '🇦🇫', coords: [67.7, 33.9] },
  '012': { nome: 'Argélia', bandeira: '🇩🇿', coords: [1.7, 28.0] },
  '024': { nome: 'Angola', bandeira: '🇦🇴', coords: [17.9, -11.2] },
  '032': { nome: 'Argentina', bandeira: '🇦🇷', coords: [-63.6, -38.4] },
  '036': { nome: 'Austrália', bandeira: '🇦🇺', coords: [133.8, -25.3] },
  '040': { nome: 'Áustria', bandeira: '🇦🇹', coords: [14.6, 47.5] },
  '048': { nome: 'Bahrein', bandeira: '🇧🇭', coords: [50.55, 26.07] },
  '056': { nome: 'Bélgica', bandeira: '🇧🇪', coords: [4.5, 50.5] },
  '068': { nome: 'Bolívia', bandeira: '🇧🇴', coords: [-63.6, -16.3] },
  '076': { nome: 'Brasil', bandeira: '🇧🇷', coords: [-51.9, -14.2] },
  '112': { nome: 'Belarus', bandeira: '🇧🇾', coords: [27.9, 53.7] },
  '124': { nome: 'Canadá', bandeira: '🇨🇦', coords: [-106.3, 56.1] },
  '152': { nome: 'Chile', bandeira: '🇨🇱', coords: [-71.5, -35.7] },
  '156': { nome: 'China', bandeira: '🇨🇳', coords: [104.2, 35.8] },
  '158': { nome: 'Taiwan', bandeira: '🇹🇼', coords: [121.0, 23.7] },
  '170': { nome: 'Colômbia', bandeira: '🇨🇴', coords: [-74.3, 4.6] },
  '191': { nome: 'Croácia', bandeira: '🇭🇷', coords: [15.2, 45.1] },
  '192': { nome: 'Cuba', bandeira: '🇨🇺', coords: [-77.8, 21.5] },
  '196': { nome: 'Chipre', bandeira: '🇨🇾', coords: [33.4, 35.1] },
  '203': { nome: 'República Tcheca', bandeira: '🇨🇿', coords: [15.5, 49.8] },
  '208': { nome: 'Dinamarca', bandeira: '🇩🇰', coords: [9.5, 56.3] },
  '218': { nome: 'Equador', bandeira: '🇪🇨', coords: [-78.2, -1.8] },
  '246': { nome: 'Finlândia', bandeira: '🇫🇮', coords: [25.7, 61.9] },
  '250': { nome: 'França', bandeira: '🇫🇷', coords: [2.2, 46.2] },
  '276': { nome: 'Alemanha', bandeira: '🇩🇪', coords: [10.4, 51.2] },
  '288': { nome: 'Gana', bandeira: '🇬🇭', coords: [-1.0, 7.9] },
  '300': { nome: 'Grécia', bandeira: '🇬🇷', coords: [21.8, 39.1] },
  '348': { nome: 'Hungria', bandeira: '🇭🇺', coords: [19.5, 47.2] },
  '352': { nome: 'Islândia', bandeira: '🇮🇸', coords: [-19.0, 64.9] },
  '356': { nome: 'Índia', bandeira: '🇮🇳', coords: [78.9, 20.6] },
  '360': { nome: 'Indonésia', bandeira: '🇮🇩', coords: [113.9, -0.8] },
  '364': { nome: 'Irã', bandeira: '🇮🇷', coords: [53.7, 32.4] },
  '372': { nome: 'Irlanda', bandeira: '🇮🇪', coords: [-8.2, 53.4] },
  '376': { nome: 'Israel', bandeira: '🇮🇱', coords: [34.9, 31.4] },
  '380': { nome: 'Itália', bandeira: '🇮🇹', coords: [12.6, 42.5] },
  '392': { nome: 'Japão', bandeira: '🇯🇵', coords: [138.2, 36.2] },
  '404': { nome: 'Quênia', bandeira: '🇰🇪', coords: [37.9, 0.0] },
  '410': { nome: 'Coreia do Sul', bandeira: '🇰🇷', coords: [127.8, 35.9] },
  '422': { nome: 'Líbano', bandeira: '🇱🇧', coords: [35.9, 33.9] },
  '484': { nome: 'México', bandeira: '🇲🇽', coords: [-102.5, 23.6] },
  '504': { nome: 'Marrocos', bandeira: '🇲🇦', coords: [-7.1, 31.8] },
  '508': { nome: 'Moçambique', bandeira: '🇲🇿', coords: [35.5, -18.7] },
  '528': { nome: 'Países Baixos', bandeira: '🇳🇱', coords: [5.3, 52.1] },
  '554': { nome: 'Nova Zelândia', bandeira: '🇳🇿', coords: [174.9, -40.9] },
  '566': { nome: 'Nigéria', bandeira: '🇳🇬', coords: [8.7, 9.1] },
  '578': { nome: 'Noruega', bandeira: '🇳🇴', coords: [8.5, 60.5] },
  '586': { nome: 'Paquistão', bandeira: '🇵🇰', coords: [69.3, 30.4] },
  '600': { nome: 'Paraguai', bandeira: '🇵🇾', coords: [-58.4, -23.4] },
  '604': { nome: 'Peru', bandeira: '🇵🇪', coords: [-75.0, -9.2] },
  '608': { nome: 'Filipinas', bandeira: '🇵🇭', coords: [121.8, 12.9] },
  '616': { nome: 'Polônia', bandeira: '🇵🇱', coords: [19.1, 51.9] },
  '620': { nome: 'Portugal', bandeira: '🇵🇹', coords: [-8.2, 39.4] },
  '642': { nome: 'Romênia', bandeira: '🇷🇴', coords: [24.9, 45.9] },
  '643': { nome: 'Rússia', bandeira: '🇷🇺', coords: [95.0, 61.5] },
  '688': { nome: 'Sérvia', bandeira: '🇷🇸', coords: [21.0, 44.0] },
  '704': { nome: 'Vietnã', bandeira: '🇻🇳', coords: [108.3, 14.1] },
  '710': { nome: 'África do Sul', bandeira: '🇿🇦', coords: [22.9, -30.6] },
  '724': { nome: 'Espanha', bandeira: '🇪🇸', coords: [-3.7, 40.4] },
  '752': { nome: 'Suécia', bandeira: '🇸🇪', coords: [18.6, 60.1] },
  '756': { nome: 'Suíça', bandeira: '🇨🇭', coords: [8.2, 46.8] },
  '792': { nome: 'Turquia', bandeira: '🇹🇷', coords: [35.2, 38.9] },
  '804': { nome: 'Ucrânia', bandeira: '🇺🇦', coords: [31.2, 48.4] },
  '818': { nome: 'Egito', bandeira: '🇪🇬', coords: [30.8, 26.8] },
  '826': { nome: 'Reino Unido', bandeira: '🇬🇧', coords: [-2.5, 54.0] },
  '840': { nome: 'Estados Unidos', bandeira: '🇺🇸', coords: [-98.6, 39.8] },
  '858': { nome: 'Uruguai', bandeira: '🇺🇾', coords: [-55.8, -32.5] },
  '862': { nome: 'Venezuela', bandeira: '🇻🇪', coords: [-66.6, 6.4] }
};

const NACIONALIDADE_PARA_ISO = {
  'afegao': '004', 'afega': '004', 'afeganistao': '004',
  'argelino': '012', 'argelina': '012', 'argelia': '012',
  'angolano': '024', 'angolana': '024', 'angola': '024',
  'argentino': '032', 'argentina': '032',
  'australiano': '036', 'australiana': '036', 'australia': '036',
  'austriaco': '040', 'austriaca': '040', 'austria': '040',
  'bahreinita': '048', 'bareinita': '048', 'bahrein': '048',
  'belga': '056', 'belgica': '056',
  'boliviano': '068', 'boliviana': '068', 'bolivia': '068',
  'brasileiro': '076', 'brasileira': '076', 'brasil': '076',
  'bielorrusso': '112', 'bielorrussa': '112', 'bielorusso': '112', 'belarusso': '112', 'belarussa': '112', 'belarus': '112',
  'canadense': '124', 'canada': '124',
  'chileno': '152', 'chilena': '152', 'chile': '152',
  'chines': '156', 'chinesa': '156', 'china': '156',
  'taiwanes': '158', 'taiwanesa': '158', 'taiwan': '158',
  'colombiano': '170', 'colombiana': '170', 'colombia': '170',
  'croata': '191', 'croacia': '191',
  'cubano': '192', 'cubana': '192', 'cuba': '192',
  'cipriota': '196', 'chipre': '196',
  'tcheco': '203', 'tcheca': '203', 'checo': '203', 'checa': '203', 'austro-hungaro': '203', 'austro-hungara': '203',
  'dinamarques': '208', 'dinamarquesa': '208', 'dinamarca': '208',
  'equatoriano': '218', 'equatoriana': '218', 'equador': '218',
  'finlandes': '246', 'finlandesa': '246', 'finlandia': '246',
  'frances': '250', 'francesa': '250', 'franca': '250',
  'alemao': '276', 'alema': '276', 'alemanha': '276',
  'ganes': '288', 'ganesa': '288', 'gana': '288',
  'grego': '300', 'grega': '300', 'grecia': '300',
  'hungaro': '348', 'hungara': '348', 'hungria': '348',
  'islandes': '352', 'islandesa': '352', 'islandia': '352',
  'indiano': '356', 'indiana': '356', 'india': '356',
  'indonesio': '360', 'indonesia': '360',
  'iraniano': '364', 'iraniana': '364', 'persa': '364', 'ira': '364',
  'irlandes': '372', 'irlandesa': '372', 'irlanda': '372',
  'israelense': '376', 'israelita': '376', 'israel': '376',
  'italiano': '380', 'italiana': '380', 'italia': '380', 'florentino': '380', 'florentina': '380', 'romano': '380', 'romana': '380',
  'japones': '392', 'japonesa': '392', 'japao': '392',
  'queniano': '404', 'queniana': '404', 'quenia': '404',
  'sul-coreano': '410', 'sul-coreana': '410', 'coreano': '410', 'coreana': '410', 'coreia do sul': '410',
  'libanes': '422', 'libanesa': '422', 'libano': '422',
  'mexicano': '484', 'mexicana': '484', 'mexico': '484',
  'marroquino': '504', 'marroquina': '504', 'marrocos': '504',
  'mocambicano': '508', 'mocambicana': '508', 'mocambique': '508',
  'neerlandes': '528', 'neerlandesa': '528', 'holandes': '528', 'holandesa': '528', 'paises baixos': '528', 'holanda': '528',
  'neozelandes': '554', 'neozelandesa': '554', 'nova zelandia': '554',
  'nigeriano': '566', 'nigeriana': '566', 'nigeria': '566',
  'noruegues': '578', 'norueguesa': '578', 'noruega': '578',
  'paquistanes': '586', 'paquistanesa': '586', 'paquistao': '586',
  'paraguaio': '600', 'paraguaia': '600', 'paraguai': '600',
  'peruano': '604', 'peruana': '604', 'peru': '604',
  'filipino': '608', 'filipina': '608', 'filipinas': '608',
  'polones': '616', 'polonesa': '616', 'polaco': '616', 'polaca': '616', 'polonia': '616',
  'portugues': '620', 'portuguesa': '620', 'portugal': '620',
  'romeno': '642', 'romena': '642', 'romenia': '642',
  'russo': '643', 'russa': '643', 'russia': '643', 'sovietico': '643', 'sovietica': '643',
  'servio': '688', 'servia': '688',
  'vietnamita': '704', 'vietna': '704',
  'sul-africano': '710', 'sul-africana': '710', 'africa do sul': '710',
  'espanhol': '724', 'espanhola': '724', 'espanha': '724', 'catalao': '724', 'catala': '724',
  'sueco': '752', 'sueca': '752', 'suecia': '752',
  'suico': '756', 'suica': '756',
  'turco': '792', 'turca': '792', 'turquia': '792',
  'ucraniano': '804', 'ucraniana': '804', 'ucrania': '804',
  'egipcio': '818', 'egipcia': '818', 'egito': '818',
  'britanico': '826', 'britanica': '826', 'ingles': '826', 'inglesa': '826', 'escoces': '826', 'escocesa': '826', 'gales': '826', 'galesa': '826', 'norte-irlandes': '826', 'norte-irlandesa': '826', 'reino unido': '826',
  'estadunidense': '840', 'estadounidense': '840', 'americano': '840', 'americana': '840', 'norte-americano': '840', 'norte-americana': '840', 'estados unidos': '840',
  'uruguaio': '858', 'uruguaia': '858', 'uruguai': '858',
  'venezuelano': '862', 'venezuelana': '862', 'venezuela': '862'
};

const PREFIXO_COMPOSTO_ISO = {
  'sino': '156', 'nipo': '392', 'irano': '364', 'franco': '250', 'ucrano': '804',
  'luso': '620', 'hispano': '724', 'italo': '380', 'teuto': '276', 'germano': '276',
  'anglo': '826', 'russo': '643', 'indo': '356', 'americo': '840', 'brasilo': '076',
  'greco': '300', 'polono': '616', 'tcheco': '203', 'coreo': '410', 'libano': '422',
  'turco': '792', 'egipcio': '818', 'austro': '040', 'belgo': '056', 'sueco': '752'
};

const OBSERVACAO_REGIONAL = new Set([
  'escoces', 'escocesa', 'florentino', 'florentina', 'austro-hungaro', 'austro-hungara',
  'gales', 'galesa', 'catalao', 'catala', 'romano', 'romana'
]);

const MICRO_PAISES_PIN = new Set(['048', '196', '376', '056', '422']);

function resolverPaisAutor(nacBruta) {
  const original = String(nacBruta || '').trim();
  if (!original || original === '?' || original === '-') return null;
  const norm = normalizar(original);
  if (!norm || norm === '?' || norm.includes('carece de dados') || norm === 'desconhecido' || norm === 'desconhecida' || norm === 'n/a') {
    return null;
  }

  let iso = NACIONALIDADE_PARA_ISO[norm] || null;
  let observacao = OBSERVACAO_REGIONAL.has(norm) ? original : '';

  if (!iso && /[-/]/.test(norm)) {
    const partes = norm.split(/[-/]/).map(p => p.trim()).filter(Boolean);
    const p0 = partes[0] || '';
    const p1 = partes[1] || '';
    iso = PREFIXO_COMPOSTO_ISO[p0] || NACIONALIDADE_PARA_ISO[p0] || NACIONALIDADE_PARA_ISO[p1] || null;
    if (iso) observacao = original;
  }

  if (!iso) return null;
  const info = PAISES_INFO[iso];
  if (!info) return null;
  return { iso, nome: info.nome, bandeira: info.bandeira, coords: info.coords, observacao };
}

function chaveOrdemLeitura(l) {
  const iso = brParaIso(l.termino);
  if (iso) return iso + '-' + String(l.linha || 0).padStart(5, '0');
  const abaAno = /^\d{4}$/.test(String(l.aba || '')) ? String(l.aba) : '0000';
  return abaAno + '-00-00-' + String(l.linha || 0).padStart(5, '0');
}

function construirIndiceAtlas() {
  const porPais = {};
  const livros = (dadosGlobais && dadosGlobais.livros) ? dadosGlobais.livros : [];
  livros.forEach(l => {
    if (l.status !== 'lido') return;
    const res = resolverPaisAutor(l.nacionalidade);
    if (!res) return;
    if (!porPais[res.iso]) {
      porPais[res.iso] = {
        iso: res.iso, nome: res.nome, bandeira: res.bandeira, coords: res.coords,
        totalLivros: 0, autoresMap: {}
      };
    }
    const pais = porPais[res.iso];
    pais.totalLivros++;
    const nomeAutor = String(l.autor || 'Autor desconhecido').trim() || 'Autor desconhecido';
    const keyAutor = normalizar(nomeAutor);
    if (!pais.autoresMap[keyAutor]) {
      pais.autoresMap[keyAutor] = { nome: nomeAutor, observacao: res.observacao || '', livros: [] };
    } else if (res.observacao && !pais.autoresMap[keyAutor].observacao) {
      pais.autoresMap[keyAutor].observacao = res.observacao;
    }
    pais.autoresMap[keyAutor].livros.push(l);
  });

  let maxLivros = 1;
  const listaPaises = Object.values(porPais).map(p => {
    const autores = Object.values(p.autoresMap).map(a => {
      a.livros.sort((x, y) => chaveOrdemLeitura(y).localeCompare(chaveOrdemLeitura(x)));
      return a;
    }).sort((a, b) => {
      if (b.livros.length !== a.livros.length) return b.livros.length - a.livros.length;
      const cmpData = chaveOrdemLeitura(b.livros[0]).localeCompare(chaveOrdemLeitura(a.livros[0]));
      if (cmpData !== 0) return cmpData;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
    if (p.totalLivros > maxLivros) maxLivros = p.totalLivros;
    return {
      iso: p.iso, nome: p.nome, bandeira: p.bandeira, coords: p.coords,
      totalLivros: p.totalLivros, autores
    };
  }).sort((a, b) => b.totalLivros - a.totalLivros || a.nome.localeCompare(b.nome, 'pt-BR'));

  const mapa = {};
  listaPaises.forEach(p => { mapa[p.iso] = p; });
  return { porPais: mapa, listaPaises, maxLivros };
}

function contarPaisesReais() {
  if (!dadosGlobais || !dadosGlobais.livros) return 0;
  const set = new Set();
  dadosGlobais.livros.forEach(l => {
    if (l.status !== 'lido') return;
    const res = resolverPaisAutor(l.nacionalidade);
    if (res) set.add(res.iso);
  });
  return set.size;
}

/* --- GLOBO 3D (D3-GEO ORTHOGRAPHIC + TOPOJSON LAZY-LOAD) --- */
let atlasIndice = null;
let atlasGeoFeatures = null;
let atlasIsoNoMapa = new Set();
let atlasLoadingPromise = null;
let atlasCanvasIniciado = false;
let atlasRotacao = [45, -10];
let atlasZoom = 1;
let atlasPaisSelecionado = null;
let atlasAnimFrame = null;
let atlasPinsTela = [];

function carregarScriptDinamico(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector('script[src="' + src + '"]')) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Falha ao carregar ' + src));
    document.head.appendChild(s);
  });
}

async function carregarRecursosAtlas() {
  if (atlasGeoFeatures) return atlasGeoFeatures;
  if (atlasLoadingPromise) return atlasLoadingPromise;

  atlasLoadingPromise = (async () => {
    if (typeof d3 === 'undefined' || !d3.geoOrthographic) {
      await carregarScriptDinamico('https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js');
    }
    if (typeof topojson === 'undefined' || !topojson.feature) {
      await carregarScriptDinamico('https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js');
    }
    const resp = await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json');
    if (!resp.ok) throw new Error('Mapa mundial indisponível');
    const topo = await resp.json();
    const geo = topojson.feature(topo, topo.objects.countries);
    atlasGeoFeatures = geo.features.map(f => ({
      ...f,
      _iso: String(f.id || '').padStart(3, '0')
    }));
    atlasIsoNoMapa = new Set(atlasGeoFeatures.map(f => f._iso));
    return atlasGeoFeatures;
  })();

  try {
    return await atlasLoadingPromise;
  } catch (err) {
    atlasLoadingPromise = null;
    throw err;
  }
}

function corCalorAtlas(qtd, escuro) {
  if (!qtd) return escuro ? '#302a26' : '#e9e2d7';
  if (escuro) {
    if (qtd === 1) return '#8c5e50';
    if (qtd <= 4) return '#b36a56';
    if (qtd <= 14) return '#cf7e66';
    return '#e5a189';
  }
  if (qtd === 1) return '#e3b7a6';
  if (qtd <= 4) return '#cf8a73';
  if (qtd <= 14) return '#b85d4b';
  return '#7d3832';
}

function getProjecaoAtlas(w, h) {
  const raio = (Math.min(w, h) * 0.455) * atlasZoom;
  return d3.geoOrthographic()
    .scale(raio)
    .translate([w / 2, h / 2])
    .rotate([atlasRotacao[0], atlasRotacao[1], 0])
    .clipAngle(90);
}

function desenharGloboAtlas() {
  const canvas = document.getElementById('atlasCanvas');
  if (!canvas || !atlasGeoFeatures || typeof d3 === 'undefined' || !d3.geoOrthographic) return;

  const wrap = document.getElementById('atlasGlobeWrap');
  const cssSize = Math.max(220, Math.min(340, (wrap && wrap.clientWidth) ? wrap.clientWidth : 340));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(cssSize * dpr) || canvas.height !== Math.round(cssSize * dpr)) {
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssSize, cssSize);

  const escuro = document.documentElement.getAttribute('data-theme') === 'dark';
  const proj = getProjecaoAtlas(cssSize, cssSize);
  const path = d3.geoPath(proj, ctx);
  const cx = cssSize / 2, cy = cssSize / 2, raio = proj.scale();

  // Sombra suave sob a esfera
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy + 4, raio, 0, Math.PI * 2);
  ctx.shadowColor = escuro ? 'rgba(0,0,0,0.55)' : 'rgba(36,31,27,0.16)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = escuro ? '#182128' : '#d5e2e8';
  ctx.fill();
  ctx.restore();

  // Oceano com iluminação 3D
  const oceanGrad = ctx.createRadialGradient(cx - raio * 0.32, cy - raio * 0.32, raio * 0.08, cx, cy, raio);
  if (escuro) {
    oceanGrad.addColorStop(0, '#2a3843');
    oceanGrad.addColorStop(0.65, '#1b252d');
    oceanGrad.addColorStop(1, '#10161c');
  } else {
    oceanGrad.addColorStop(0, '#eef4f6');
    oceanGrad.addColorStop(0.65, '#d7e3e8');
    oceanGrad.addColorStop(1, '#b8cbd4');
  }
  ctx.beginPath();
  path({ type: 'Sphere' });
  ctx.fillStyle = oceanGrad;
  ctx.fill();

  // Grade geográfica discreta
  ctx.beginPath();
  path(d3.geoGraticule10());
  ctx.strokeStyle = escuro ? 'rgba(255,255,255,0.05)' : 'rgba(36,31,27,0.06)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Países
  const mapaPaises = (atlasIndice && atlasIndice.porPais) ? atlasIndice.porPais : {};
  let featureSelecionada = null;
  atlasGeoFeatures.forEach(f => {
    const info = mapaPaises[f._iso];
    const qtd = info ? info.totalLivros : 0;
    ctx.beginPath();
    path(f);
    ctx.fillStyle = corCalorAtlas(qtd, escuro);
    ctx.fill();
    ctx.strokeStyle = escuro ? 'rgba(22,19,17,0.72)' : 'rgba(253,250,245,0.85)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
    if (f._iso === atlasPaisSelecionado) featureSelecionada = f;
  });

  // Destaque dourado no país selecionado
  if (featureSelecionada) {
    ctx.beginPath();
    path(featureSelecionada);
    ctx.strokeStyle = escuro ? '#f0c05a' : '#c9962b';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // Pins para microestados ou países ausentes da malha 110m (ex: Bahrein, Chipre, Israel)
  atlasPinsTela = [];
  const centroGeo = [-atlasRotacao[0], -atlasRotacao[1]];
  Object.values(mapaPaises).forEach(p => {
    const precisaPin = !atlasIsoNoMapa.has(p.iso) || MICRO_PAISES_PIN.has(p.iso);
    if (!precisaPin || !p.coords) return;
    if (d3.geoDistance(p.coords, centroGeo) >= Math.PI / 2 - 0.05) return;
    const pt = proj(p.coords);
    if (!pt) return;
    const ativo = p.iso === atlasPaisSelecionado;
    atlasPinsTela.push({ iso: p.iso, x: pt[0], y: pt[1] });
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], ativo ? 5.8 : 4.2, 0, Math.PI * 2);
    ctx.fillStyle = ativo ? (escuro ? '#f0c05a' : '#c9962b') : (escuro ? '#e5a189' : '#b85d4b');
    ctx.fill();
    ctx.strokeStyle = escuro ? '#161311' : '#fdfaf5';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });

  // Borda externa atmosférica da esfera
  ctx.beginPath();
  path({ type: 'Sphere' });
  ctx.strokeStyle = escuro ? 'rgba(212,130,108,0.28)' : 'rgba(125,56,50,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

function inicializarCanvasAtlas() {
  if (atlasCanvasIniciado) return;
  const canvas = document.getElementById('atlasCanvas');
  if (!canvas) return;
  atlasCanvasIniciado = true;

  let arrastando = false;
  let moveu = false;
  let inicioX = 0, inicioY = 0, ultX = 0, ultY = 0;

  canvas.addEventListener('pointerdown', e => {
    if (!atlasGeoFeatures) return;
    if (atlasAnimFrame) { cancelAnimationFrame(atlasAnimFrame); atlasAnimFrame = null; }
    arrastando = true;
    moveu = false;
    inicioX = ultX = e.clientX;
    inicioY = ultY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });

  canvas.addEventListener('pointermove', e => {
    if (!arrastando) return;
    const dx = e.clientX - ultX;
    const dy = e.clientY - ultY;
    if (Math.hypot(e.clientX - inicioX, e.clientY - inicioY) > 5) moveu = true;
    ultX = e.clientX;
    ultY = e.clientY;
    const sens = 0.42 / Math.max(0.8, atlasZoom);
    atlasRotacao[0] = (atlasRotacao[0] + dx * sens) % 360;
    atlasRotacao[1] = Math.max(-65, Math.min(65, atlasRotacao[1] - dy * sens));
    desenharGloboAtlas();
  });

  const finalizarPonteiro = e => {
    if (!arrastando) return;
    arrastando = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    if (!moveu) tratarCliqueNoGlobo(e);
  };

  canvas.addEventListener('pointerup', finalizarPonteiro);
  canvas.addEventListener('pointercancel', () => { arrastando = false; });
}

function tratarCliqueNoGlobo(e) {
  const canvas = document.getElementById('atlasCanvas');
  if (!canvas || !atlasGeoFeatures || typeof d3 === 'undefined') return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  // 1) Prioriza pins de microestados
  for (let i = 0; i < atlasPinsTela.length; i++) {
    const pin = atlasPinsTela[i];
    if (Math.hypot(x - pin.x, y - pin.y) <= 13) {
      selecionarPaisAtlas(pin.iso, false);
      return;
    }
  }

  // 2) Hit-test polígono na projeção ortográfica
  const proj = getProjecaoAtlas(rect.width, rect.height);
  const coords = proj.invert([x, y]);
  if (!coords || !isFinite(coords[0]) || !isFinite(coords[1])) return;
  const centroGeo = [-atlasRotacao[0], -atlasRotacao[1]];
  if (d3.geoDistance(coords, centroGeo) > Math.PI / 2) return;

  const atingido = atlasGeoFeatures.find(f => d3.geoContains(f, coords));
  if (!atingido) return;
  if (atlasIndice && atlasIndice.porPais[atingido._iso]) {
    selecionarPaisAtlas(atingido._iso, false);
  } else {
    showToast('Ainda não há livros lidos deste país no seu acervo.');
  }
}

function girarAtlasPara(coords) {
  if (!coords) return;
  if (atlasAnimFrame) { cancelAnimationFrame(atlasAnimFrame); atlasAnimFrame = null; }
  const alvoLon = -coords[0];
  const alvoLat = Math.max(-55, Math.min(55, -coords[1]));
  const iniLon = atlasRotacao[0];
  const iniLat = atlasRotacao[1];
  let dLon = ((alvoLon - iniLon + 540) % 360) - 180;
  const dLat = alvoLat - iniLat;
  const inicio = performance.now();
  const duracao = 440;

  function passo(agora) {
    const t = Math.min(1, (agora - inicio) / duracao);
    const ease = 1 - Math.pow(1 - t, 3);
    atlasRotacao = [iniLon + dLon * ease, iniLat + dLat * ease];
    desenharGloboAtlas();
    if (t < 1) {
      atlasAnimFrame = requestAnimationFrame(passo);
    } else {
      atlasAnimFrame = null;
    }
  }
  atlasAnimFrame = requestAnimationFrame(passo);
}

function zoomAtlas(fator) {
  atlasZoom = Math.max(0.85, Math.min(2.6, atlasZoom * fator));
  desenharGloboAtlas();
}

function resetarAtlas() {
  atlasZoom = 1;
  const alvo = (atlasPaisSelecionado && atlasIndice && atlasIndice.porPais[atlasPaisSelecionado])
    ? atlasIndice.porPais[atlasPaisSelecionado].coords
    : [-45, 10];
  girarAtlasPara(alvo);
}

async function abrirModalAtlas() {
  if (!dadosGlobais) return;
  atlasIndice = construirIndiceAtlas();
  const totalPaises = atlasIndice.listaPaises.length;
  const totalLivros = atlasIndice.listaPaises.reduce((s, p) => s + p.totalLivros, 0);
  document.getElementById('atlasSub').textContent =
    totalPaises + ' países representados em ' + formatarNumero(totalLivros) + ' leituras concluídas — arraste o globo ou escolha um país abaixo.';

  renderChipsAtlas();
  abrirModal('modalAtlas');
  inicializarCanvasAtlas();

  if (!atlasPaisSelecionado || !atlasIndice.porPais[atlasPaisSelecionado]) {
    atlasPaisSelecionado = atlasIndice.listaPaises.length ? atlasIndice.listaPaises[0].iso : null;
  }
  if (atlasPaisSelecionado) {
    renderPainelPaisAtlas(atlasPaisSelecionado, false);
    atualizarChipAtivoAtlas();
  } else {
    document.getElementById('atlasDetail').innerHTML = '<div class="meta-empty">Nenhum livro concluído com nacionalidade mapeada ainda.</div>';
  }

  const loadingEl = document.getElementById('atlasLoading');
  if (!atlasGeoFeatures) {
    loadingEl.textContent = 'Carregando globo 3D...';
    loadingEl.classList.add('open');
    try {
      await carregarRecursosAtlas();
      loadingEl.classList.remove('open');
      if (atlasPaisSelecionado && atlasIndice.porPais[atlasPaisSelecionado]) {
        const c = atlasIndice.porPais[atlasPaisSelecionado].coords;
        atlasRotacao = [-c[0], Math.max(-55, Math.min(55, -c[1]))];
      }
      desenharGloboAtlas();
    } catch (err) {
      loadingEl.textContent = 'Globo 3D offline — use os países abaixo para explorar.';
      loadingEl.classList.add('open');
    }
  } else {
    loadingEl.classList.remove('open');
    desenharGloboAtlas();
  }
}

function renderChipsAtlas() {
  const box = document.getElementById('atlasChips');
  box.innerHTML = '';
  if (!atlasIndice || !atlasIndice.listaPaises.length) return;
  atlasIndice.listaPaises.forEach(p => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'atlas-chip' + (p.iso === atlasPaisSelecionado ? ' active' : '');
    btn.setAttribute('data-iso', p.iso);
    btn.innerHTML = '<span>' + p.bandeira + '</span><span>' + escapeHtml(p.nome) + '</span><span class="atlas-chip-cnt">' + p.totalLivros + '</span>';
    btn.onclick = () => selecionarPaisAtlas(p.iso, true);
    box.appendChild(btn);
  });
}

function atualizarChipAtivoAtlas() {
  document.querySelectorAll('#atlasChips .atlas-chip').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-iso') === atlasPaisSelecionado);
  });
}

function selecionarPaisAtlas(iso, girar) {
  if (!atlasIndice || !atlasIndice.porPais[iso]) return;
  atlasPaisSelecionado = iso;
  atualizarChipAtivoAtlas();
  renderPainelPaisAtlas(iso, false);
  if (girar && atlasGeoFeatures) {
    girarAtlasPara(atlasIndice.porPais[iso].coords);
  } else if (atlasGeoFeatures) {
    desenharGloboAtlas();
  }
}

function renderPainelPaisAtlas(iso, mostrarTodos) {
  const box = document.getElementById('atlasDetail');
  const pais = atlasIndice && atlasIndice.porPais[iso];
  if (!pais) {
    box.innerHTML = '<div class="meta-empty">Toque em um país colorido no globo ou na lista abaixo.</div>';
    return;
  }

  const totalAut = pais.autores.length;
  const visiveis = mostrarTodos ? pais.autores : pais.autores.slice(0, 5);
  box.innerHTML =
    '<div class="atlas-country-head">' +
      '<div>' +
        '<div class="atlas-country-name">' + pais.bandeira + ' ' + escapeHtml(pais.nome) + '</div>' +
        '<div class="atlas-country-sub">' + pais.totalLivros + (pais.totalLivros === 1 ? ' livro lido' : ' livros lidos') + ' • ' + totalAut + (totalAut === 1 ? ' autor' : ' autores') + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="atlas-author-list" id="atlasAuthorList"></div>';

  const listEl = document.getElementById('atlasAuthorList');
  visiveis.forEach(a => {
    const item = document.createElement('div');
    item.className = 'atlas-author-item';
    item.onclick = () => renderPainelAutorAtlas(iso, a);

    const maisRecente = a.livros[0];
    const extra = a.livros.length > 1 ? (' e +' + (a.livros.length - 1)) : '';
    const noteHtml = a.observacao ? '<span class="atlas-author-note">(' + escapeHtml(a.observacao) + ')</span>' : '';

    item.innerHTML =
      '<div style="min-width:0;">' +
        '<div class="atlas-author-name">' + escapeHtml(a.nome) + noteHtml + '</div>' +
        '<div class="atlas-author-latest">' + escapeHtml(maisRecente ? maisRecente.titulo : '') + extra + '</div>' +
      '</div>' +
      '<span class="atlas-author-arrow">›</span>';
    listEl.appendChild(item);
  });

  if (totalAut > 5) {
    const btnMais = document.createElement('button');
    btnMais.type = 'button';
    btnMais.className = 'btn-pill atlas-more-btn';
    btnMais.textContent = mostrarTodos ? 'Mostrar apenas os 5 principais' : ('Ver todos os ' + totalAut + ' autores');
    btnMais.onclick = () => renderPainelPaisAtlas(iso, !mostrarTodos);
    box.appendChild(btnMais);
  }
}

function renderPainelAutorAtlas(iso, autorObj) {
  const box = document.getElementById('atlasDetail');
  const pais = atlasIndice && atlasIndice.porPais[iso];
  if (!pais || !autorObj) return;

  box.innerHTML = '';

  const btnVoltar = document.createElement('button');
  btnVoltar.type = 'button';
  btnVoltar.className = 'btn-pill';
  btnVoltar.style.cssText = 'padding:5px 11px; font-size:12px; margin-bottom:10px;';
  btnVoltar.textContent = '← Voltar para ' + pais.bandeira + ' ' + pais.nome;
  btnVoltar.onclick = () => renderPainelPaisAtlas(iso, false);
  box.appendChild(btnVoltar);

  const head = document.createElement('div');
  head.className = 'atlas-country-head';
  const noteHtml = autorObj.observacao ? ' <span class="atlas-author-note">(' + escapeHtml(autorObj.observacao) + ')</span>' : '';
  head.innerHTML =
    '<div>' +
      '<div class="atlas-country-name">' + escapeHtml(autorObj.nome) + noteHtml + '</div>' +
      '<div class="atlas-country-sub">' + autorObj.livros.length + (autorObj.livros.length === 1 ? ' obra lida' : ' obras lidas') + '</div>' +
    '</div>';
  box.appendChild(head);

  const listEl = document.createElement('div');
  listEl.className = 'meta-book-list';
  autorObj.livros.forEach(l => {
    const row = document.createElement('div');
    row.className = 'meta-book-item';
    row.onclick = () => { fecharModal('modalAtlas'); abrirModalLivro(l); };

    const quando = l.termino ? ('Lido em ' + l.termino) : (l.aba ? ('Lido em ' + l.aba) : 'Concluído');
    const extras = [quando];
    if (l.anoPublicacao >= 1000) extras.push('Pub. ' + l.anoPublicacao);
    if (l.formato) extras.push(l.formato);

    const left = document.createElement('div');
    left.style.minWidth = '0';
    left.innerHTML =
      '<div class="meta-book-title">' + (l.bibVida ? '🏆 ' : '') + escapeHtml(l.titulo) + '</div>' +
      '<div class="meta-book-meta">' + escapeHtml(extras.join(' • ')) + '</div>';
    row.appendChild(left);

    const right = document.createElement('span');
    if (l.nota >= 1 && l.nota <= 5) {
      right.className = 'cat-stars';
      right.textContent = '★'.repeat(l.nota);
    } else {
      right.className = 'tag';
      right.textContent = '✓';
    }
    row.appendChild(right);
    listEl.appendChild(row);
  });
  box.appendChild(listEl);
}

/* --- LINHA DO TEMPO DE PUBLICAÇÃO --- */
let timelinePorAno = {};
let timelineAnosOrd = [];
let timelineAnoAtual = null;

function abrirModalTimeline() {
  if (!dadosGlobais) return;
  timelinePorAno = {};
  let totalComAno = 0;
  (dadosGlobais.livros || []).forEach(l => {
    const ano = Number(l.anoPublicacao);
    if (!ano || ano < 1000 || ano > 2100) return;
    if (!timelinePorAno[ano]) timelinePorAno[ano] = [];
    timelinePorAno[ano].push(l);
    totalComAno++;
  });

  timelineAnosOrd = Object.keys(timelinePorAno).map(Number).sort((a, b) => a - b);
  if (!timelineAnosOrd.length) {
    document.getElementById('tlSub').textContent = 'Nenhuma obra com ano de publicação cadastrado.';
    document.getElementById('tlDecades').innerHTML = '';
    document.getElementById('tlTrack').innerHTML = '';
    document.getElementById('tlPanel').innerHTML = '<div class="meta-empty">Cadastre o ano de publicação nos seus livros para explorar a linha do tempo.</div>';
    abrirModal('modalTimeline');
    return;
  }

  let picoAno = timelineAnosOrd[0], picoQtd = 0;
  timelineAnosOrd.forEach(a => {
    timelinePorAno[a].sort((x, y) => {
      const ordStatus = s => s === 'lido' ? 0 : (s === 'lendo' ? 1 : 2);
      if (ordStatus(x.status) !== ordStatus(y.status)) return ordStatus(x.status) - ordStatus(y.status);
      return (x.titulo || '').localeCompare(y.titulo || '', 'pt-BR');
    });
    if (timelinePorAno[a].length > picoQtd) { picoQtd = timelinePorAno[a].length; picoAno = a; }
  });

  document.getElementById('tlSub').textContent =
    formatarNumero(totalComAno) + ' obras distribuídas em ' + timelineAnosOrd.length + ' anos (' +
    timelineAnosOrd[0] + '–' + timelineAnosOrd[timelineAnosOrd.length - 1] + ') • Pico em ' + picoAno + ' (' + picoQtd + ' obras)';

  renderTimelineDecadas(timelineAnosOrd);

  const track = document.getElementById('tlTrack');
  track.innerHTML = '';
  timelineAnosOrd.forEach(ano => {
    const qtd = timelinePorAno[ano].length;
    const altPct = Math.max(12, Math.round((qtd / picoQtd) * 100));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tl-node';
    btn.setAttribute('data-ano', String(ano));
    btn.title = ano + ': ' + qtd + (qtd === 1 ? ' obra' : ' obras');
    btn.innerHTML =
      '<span class="tl-bar-cnt">' + qtd + '</span>' +
      '<div class="tl-bar-col"><div class="tl-bar-fill" style="height:' + altPct + '%"></div></div>' +
      '<span class="tl-year-lbl">' + ano + '</span>';
    btn.onclick = () => selecionarAnoTimeline(ano, false);
    track.appendChild(btn);
  });

  abrirModal('modalTimeline');
  const inicial = (timelineAnoAtual && timelinePorAno[timelineAnoAtual]) ? timelineAnoAtual : picoAno;
  selecionarAnoTimeline(inicial, false, true);
}

function renderTimelineDecadas(anos) {
  const decBox = document.getElementById('tlDecades');
  decBox.innerHTML = '';
  const grupos = [];
  const mapa = {};
  anos.forEach(a => {
    const chave = a < 1980 ? 'ant' : String(Math.floor(a / 10) * 10);
    const label = a < 1980 ? '≤ 1979' : (chave + 's');
    if (!mapa[chave]) {
      mapa[chave] = { chave, label, primeiroAno: a, total: 0 };
      grupos.push(mapa[chave]);
    }
    mapa[chave].total += timelinePorAno[a].length;
  });

  grupos.forEach(g => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill';
    b.setAttribute('data-decada', g.chave);
    b.textContent = g.label + ' (' + g.total + ')';
    b.onclick = () => pularDecadaTimeline(g.chave, g.primeiroAno);
    decBox.appendChild(b);
  });
}

function pularDecadaTimeline(chave, primeiroAno) {
  selecionarAnoTimeline(primeiroAno, false, true);
  document.querySelectorAll('#tlDecades .pill').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-decada') === chave);
  });
}

function selecionarAnoTimeline(ano, expandir, rolar) {
  const lista = timelinePorAno[ano] || [];
  timelineAnoAtual = ano;

  document.querySelectorAll('#tlTrack .tl-node').forEach(n => {
    const ativo = Number(n.getAttribute('data-ano')) === ano;
    n.classList.toggle('active', ativo);
    if (ativo && rolar && n.scrollIntoView) {
      setTimeout(() => n.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }), 40);
    }
  });

  const decChave = ano < 1980 ? 'ant' : String(Math.floor(ano / 10) * 10);
  document.querySelectorAll('#tlDecades .pill').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-decada') === decChave);
  });

  const panel = document.getElementById('tlPanel');
  const LIMITE = 6;
  const visiveis = expandir ? lista : lista.slice(0, LIMITE);
  const lidosAno = lista.filter(l => l.status === 'lido').length;

  panel.innerHTML =
    '<div class="tl-panel-head">' +
      '<div class="tl-panel-title">Publicados em ' + ano + '</div>' +
      '<span class="tag">' + lista.length + (lista.length === 1 ? ' obra' : ' obras') + ' • ' + lidosAno + ' lida(s)</span>' +
    '</div>' +
    '<div class="tl-books-grid" id="tlBooksGrid"></div>';

  const grid = document.getElementById('tlBooksGrid');
  visiveis.forEach(l => {
    const row = document.createElement('div');
    row.className = 'meta-book-item';
    row.onclick = () => { fecharModal('modalTimeline'); abrirModalLivro(l); };

    const meta = [l.autor];
    if (l.status === 'lido') meta.push(l.termino ? ('Lido em ' + l.termino) : ('Lido • ' + (l.aba || '')));
    else if (l.status === 'lendo') meta.push('Lendo agora');
    else meta.push('Na fila');

    const left = document.createElement('div');
    left.style.minWidth = '0';
    left.innerHTML =
      '<div class="meta-book-title">' + (l.bibVida ? '🏆 ' : '') + escapeHtml(l.titulo) + '</div>' +
      '<div class="meta-book-meta">' + escapeHtml(meta.filter(Boolean).join(' • ')) + '</div>';
    row.appendChild(left);

    const right = document.createElement('span');
    if (l.status === 'lido' && l.nota >= 1 && l.nota <= 5) {
      right.className = 'cat-stars';
      right.textContent = '★'.repeat(l.nota);
    } else if (l.status === 'lendo') {
      right.className = 'tag tag-lendo';
      right.textContent = 'Lendo';
    } else if (l.status === 'pendente') {
      right.className = 'tag tag-pend';
      right.textContent = 'Fila';
    } else {
      right.className = 'tag';
      right.textContent = '✓';
    }
    row.appendChild(right);
    grid.appendChild(row);
  });

  if (lista.length > LIMITE) {
    const btnExp = document.createElement('button');
    btnExp.type = 'button';
    btnExp.className = 'btn-pill atlas-more-btn';
    btnExp.textContent = expandir
      ? 'Recolher lista de ' + ano
      : ('Ver todos os ' + lista.length + ' livros publicados em ' + ano);
    btnExp.onclick = () => selecionarAnoTimeline(ano, !expandir, false);
    panel.appendChild(btnExp);
  }
}

/* --- VITRINE BIBLIOTECA DA VIDA --- */
function abrirModalBibVida() {
  if (!dadosGlobais) return;
  const todos = dadosGlobais.livros || [];
  const totalLidos = todos.filter(l => l.status === 'lido').length;
  const favoritos = todos
    .filter(l => l.bibVida)
    .sort((a, b) => chaveOrdemLeitura(b).localeCompare(chaveOrdemLeitura(a)));

  const pct = totalLidos > 0 ? ((favoritos.length / totalLidos) * 100).toFixed(1).replace('.', ',') : '0';
  document.getElementById('bvSub').textContent = favoritos.length
    ? (favoritos.length + (favoritos.length === 1 ? ' obra inesquecível' : ' obras inesquecíveis') + ' — ' + pct + '% das suas leituras concluídas.')
    : 'Nenhuma obra marcada na Biblioteca da Vida ainda.';

  const listEl = document.getElementById('bvList');
  listEl.innerHTML = '';

  if (!favoritos.length) {
    listEl.innerHTML = '<div class="meta-empty">Marque um livro como <strong>🏆 Biblioteca da Vida</strong> na avaliação para eternizá-lo aqui.</div>';
    abrirModal('modalBibVida');
    return;
  }

  favoritos.forEach(l => {
    const card = document.createElement('div');
    card.className = 'bv-card';
    card.onclick = () => { fecharModal('modalBibVida'); abrirModalLivro(l); };

    if (l.capa) {
      const img = document.createElement('img');
      img.className = 'bv-cover';
      img.src = l.capa;
      img.alt = l.titulo || '';
      img.loading = 'lazy';
      img.onerror = function() {
        const ph = document.createElement('div');
        ph.className = 'bv-cover-ph';
        ph.textContent = '🏆';
        this.replaceWith(ph);
      };
      card.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'bv-cover-ph';
      ph.textContent = '🏆';
      card.appendChild(ph);
    }

    const body = document.createElement('div');
    body.className = 'bv-body';
    const meta = [l.autor];
    if (l.nacionalidade && l.nacionalidade !== '?') meta.push(l.nacionalidade);
    if (l.termino) meta.push('Lido em ' + l.termino);
    else if (l.aba) meta.push(l.aba);
    if (l.nota >= 1 && l.nota <= 5) meta.push('★'.repeat(l.nota));

    body.innerHTML =
      '<div class="bv-title">' + escapeHtml(l.titulo) + '</div>' +
      '<div class="bv-meta">' + escapeHtml(meta.filter(Boolean).join(' • ')) + '</div>' +
      (l.oQueAmpliou ? '<div class="bv-note">“' + escapeHtml(l.oQueAmpliou) + '”</div>' : '');

    card.appendChild(body);
    listEl.appendChild(card);
  });

  abrirModal('modalBibVida');
}

function filtrarEstantePorBibVida() {
  fecharModal('modalBibVida');
  setStatusFiltro('bibvida');
  const el = document.getElementById('mainContent');
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ================= MODO NOTURNO ================= */
const STORAGE_TEMA = 'bib_vida_tema_v1';
const _corTemaClaro = (document.querySelector('meta[name="theme-color"]') || {}).content || '#f6f1ea';

function aplicarTema(tema) {
  const escuro = tema === 'dark';
  document.documentElement.setAttribute('data-theme', escuro ? 'dark' : 'light');

  const btn = document.getElementById('btnTema');
  if (btn) btn.textContent = escuro ? '☀️' : '🌙';

  const metaCor = document.querySelector('meta[name="theme-color"]');
  if (metaCor) metaCor.setAttribute('content', escuro ? '#161311' : _corTemaClaro);

  if (typeof Chart !== 'undefined') {
    Chart.defaults.color = escuro ? '#cfc4b8' : '#574e46';
    Chart.defaults.borderColor = escuro ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  }
  if (typeof desenharGloboAtlas === 'function' && document.getElementById('modalAtlas') && document.getElementById('modalAtlas').classList.contains('open')) {
    desenharGloboAtlas();
  }
}

function alternarTema() {
  const atual = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const proximo = atual === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(STORAGE_TEMA, proximo); } catch (e) {}
  aplicarTema(proximo);
  if (typeof renderNerdStats === 'function' && dadosGlobais) {
    try { renderNerdStats(); } catch (e) {}
  }
}

(function iniciarTemaSalvo() {
  let salvo = 'light';
  try { salvo = localStorage.getItem(STORAGE_TEMA) || 'light'; } catch (e) {}
  aplicarTema(salvo);
})();
