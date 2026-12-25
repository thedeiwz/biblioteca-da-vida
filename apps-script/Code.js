/**
 * ============================================================
 * BIBLIOTECA DA VIDA — BACKEND API (GOOGLE APPS SCRIPT)
 * ============================================================
 * Propriedades obrigatórias em Configurações do projeto → Propriedades do script:
 *   - API_PIN        : PIN secreto usado pelo PWA
 *   - GEMINI_API_KEY : Chave da API Gemini (Barista IA e identificação de capa)
 *   - PASTA_STORY_ID : ID da pasta no Google Drive com os 7 PNGs do Estúdio de Story
 */

/* ================= SEGREDOS & UTILITÁRIOS ================= */

function getSecret_(chave, obrigatorio) {
  const val = PropertiesService.getScriptProperties().getProperty(chave);
  const limpo = String(val || '').trim();
  if (obrigatorio && !limpo) {
    throw new Error('Propriedade "' + chave + '" não configurada em Configurações do projeto → Propriedades do script.');
  }
  return limpo;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizarTexto_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toNumeroSeguro_(val) {
  if (val === '' || val === null || val === undefined) return '';
  const n = Number(val);
  return (isFinite(n) && n > 0) ? n : '';
}

function normalizarMetaAno_(val) {
  if (val === '' || val === null || val === undefined || val === false) return '';
  const n = Number(String(val).trim());
  return (isFinite(n) && n >= 2000 && n <= 2100) ? Math.floor(n) : '';
}

function parseDataIso_(iso) {
  const txt = String(iso || '').trim();
  if (!txt) return '';
  const m = txt.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function parseMinutosAudio_(txt) {
  const s = String(txt || '').trim();
  const m = s.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function getAbasDeAnos_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheets()
    .map(sheet => sheet.getName())
    .filter(nome => /^\d{4}$/.test(nome))
    .sort((a, b) => Number(b) - Number(a));
}

function getAbasLeitura_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const anos = getAbasDeAnos_();
  if (ss.getSheetByName('2019 e anteriores')) {
    anos.push('2019 e anteriores');
  }
  return anos;
}

function encontrarProximaLinhaVazia_(sheet) {
  const ultimaLinha = Math.max(sheet.getLastRow(), 4);
  const valoresColA = sheet.getRange(4, 1, ultimaLinha - 3, 1).getValues();
  for (let i = 0; i < valoresColA.length; i++) {
    if (valoresColA[i][0] === '' || valoresColA[i][0] === null) {
      return i + 4;
    }
  }
  return ultimaLinha + 1;
}

function encontrarProximaLinhaVaziaPendentes_(sheet) {
  const ultimaLinha = Math.max(sheet.getLastRow(), 3);
  const valoresColA = sheet.getRange(3, 1, ultimaLinha - 2, 1).getValues();
  for (let i = 0; i < valoresColA.length; i++) {
    if (valoresColA[i][0] === '' || valoresColA[i][0] === null) {
      return i + 3;
    }
  }
  return ultimaLinha + 1;
}

function removerDePendentesPorTitulo_(titulo) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Pendentes');
  if (!sheet) return false;

  const ultima = sheet.getLastRow();
  if (ultima < 3) return false;

  const alvo = normalizarTexto_(titulo);
  if (!alvo) return false;

  const titulos = sheet.getRange(3, 1, ultima - 2, 1).getValues();
  for (let i = 0; i < titulos.length; i++) {
    if (normalizarTexto_(titulos[i][0]) === alvo) {
      sheet.deleteRow(i + 3);
      return true;
    }
  }
  return false;
}

/* ================= ROTEAMENTO WEB APP (GET / POST) ================= */

function doGet(e) {
  try {
    const p = (e && e.parameter) ? e.parameter : {};
    const action = p.action || '';

    if (!action) {
      return jsonResponse_({ ok: true, app: 'Biblioteca da Vida API 3.0 online' });
    }
    if (p.pin !== getSecret_('API_PIN', true)) {
      return jsonResponse_({ ok: false, erro: 'PIN incorreto.' });
    }

    if (action === 'ping') {
      return jsonResponse_({ ok: true, msg: 'Conectado à Biblioteca da Vida!' });
    }
    if (action === 'dados') {
      return jsonResponse_({ ok: true, data: getDadosBibliotecaV2() });
    }
    if (action === 'story_assets') {
      return jsonResponse_({ ok: true, data: getAssetsStory2027() });
    }
    if (action === 'img_base64') {
      return jsonResponse_({ ok: true, data: buscarImagemBase64(p.url || '') });
    }
    if (action === 'apple_books') {
      return jsonResponse_({ ok: true, data: buscarAppleBooks_(p.q || '', p.isbn || '') });
    }
    if (action === 'verificar_mec') {
      return jsonResponse_({ ok: true, data: verificarMecLivros_(p.titulo || '', p.autor || '') });
    }

    return jsonResponse_({ ok: false, erro: 'Ação desconhecida: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, erro: err.message });
  }
}

function doPost(e) {
  try {
    const bruto = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(bruto);

    if (body.pin !== getSecret_('API_PIN', true)) {
      return jsonResponse_({ ok: false, erro: 'PIN incorreto.' });
    }

    const action = body.action || '';
    const dados = body.dados || {};

    if (action === 'novo_livro') {
      return jsonResponse_({ ok: true, data: salvarNovoLivro(dados) });
    }
    if (action === 'editar_livro') {
      return jsonResponse_({ ok: true, data: editarLivro(dados) });
    }
    if (action === 'concluir') {
      return jsonResponse_({ ok: true, data: salvarConclusao(dados) });
    }
    if (action === 'avaliar') {
      return jsonResponse_({ ok: true, data: salvarAvaliacao(dados) });
    }
    if (action === 'iniciar_pendente') {
      return jsonResponse_({ ok: true, data: iniciarLivroPendente(dados) });
    }
    if (action === 'salvar_capa') {
      return jsonResponse_({ ok: true, data: salvarCapaLivro(dados.aba, dados.linha, dados.url) });
    }
    if (action === 'salvar_progresso') {
      return jsonResponse_({ ok: true, data: salvarProgressoLivro(dados) });
    }
    if (action === 'toggle_meta') {
      return jsonResponse_({ ok: true, data: salvarMetaLivro(dados) });
    }
    if (action === 'transcrever_citacao') {
      return jsonResponse_({ ok: true, data: transcreverCitacao_(dados) });
    }
    if (action === 'salvar_citacao') {
      return jsonResponse_({ ok: true, data: salvarCitacao_(dados) });
    }
    if (action === 'excluir_citacao') {
      return jsonResponse_({ ok: true, data: excluirCitacao_(dados) });
    }
    if (action === 'identificar_capa') {
      return jsonResponse_({ ok: true, data: identificarLivroPelaCapa_(dados) });
    }
    if (action === 'curador_ia') {
      return jsonResponse_({ ok: true, data: consultarCuradorIA_(dados) });
    }

    return jsonResponse_({ ok: false, erro: 'Ação POST desconhecida: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, erro: err.message });
  }
}

/* ================= LEITURA COMPLETA DO ACERVO ================= */

function getDadosBibliotecaV2() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const abasLeitura = getAbasLeitura_();
  const livros = [];

  let totalLidos = 0;
  let totalLendo = 0;
  let totalPaginas = 0;
  let totalMinutosAudio = 0;
  let totalBibVida = 0;

  const autoresSet = {};
  const nacSet = {};
  let anoMaisAntigo = 9999;
  let anoMaisRecente = 0;

  // 1) Abas de leitura (anos + 2019 e anteriores)
  abasLeitura.forEach(nomeAba => {
    const sheet = ss.getSheetByName(nomeAba);
    if (!sheet) return;

    const ultimaLinha = sheet.getLastRow();
    if (ultimaLinha < 4) return;

    const numLinhas = ultimaLinha - 3;
    const maxCols = Math.min(sheet.getMaxColumns(), 26);
    const display = sheet.getRange(4, 1, numLinhas, maxCols).getDisplayValues();
    const rawVals = sheet.getRange(4, 1, numLinhas, Math.min(maxCols, 18)).getValues();

    for (let i = 0; i < display.length; i++) {
      const r = display[i];
      const raw = rawVals[i];
      const titulo = (r[0] || '').trim();
      if (!titulo) continue;

      const autor = (r[1] || '').trim();
      const nac = (r[2] || '').trim();
      const inicio = (r[3] || '').trim();
      const termino = (r[4] || '').trim();
      const formato = (r[7] || '').trim() || 'Físico';
      const paginas = toNumeroSeguro_(raw[8]);
      const horas = (r[9] || '').trim();
      const anoPub = toNumeroSeguro_(raw[6]);
      const nota = toNumeroSeguro_(raw[10]);
      const bibVida = raw[13] === true;

      const estaLendo = (nomeAba !== '2019 e anteriores') && Boolean(inicio) && !termino;
      const status = estaLendo ? 'lendo' : 'lido';

      if (status === 'lendo') totalLendo++;
      else totalLidos++;

      if (paginas) totalPaginas += paginas;
      if (horas) totalMinutosAudio += parseMinutosAudio_(horas);
      if (bibVida) totalBibVida++;

      if (autor && autor !== '?') autoresSet[autor.toLowerCase()] = true;
      if (nac && nac !== '?') nacSet[nac.toLowerCase()] = true;
      if (anoPub && anoPub >= 1000 && anoPub <= 2100) {
        if (anoPub < anoMaisAntigo) anoMaisAntigo = anoPub;
        if (anoPub > anoMaisRecente) anoMaisRecente = anoPub;
      }

      livros.push({
        id: nomeAba + '_' + (i + 4),
        aba: nomeAba,
        linha: i + 4,
        status: status,
        titulo: titulo,
        autor: autor,
        nacionalidade: nac,
        inicio: inicio,
        termino: termino,
        diasLeitura: (r[5] || '').trim(),
        anoPublicacao: anoPub,
        formato: formato,
        paginas: paginas,
        horas: horas,
        nota: nota,
        recomenda: (r[11] || '').trim(),
        releria: (r[12] || '').trim(),
        bibVida: bibVida,
        intEmocional: toNumeroSeguro_(raw[14]),
        intIntelectual: toNumeroSeguro_(raw[15]),
        ritmo: (r[16] || '').trim(),
        dificuldade: toNumeroSeguro_(raw[17]),
        keywords: (r[18] || '').trim(),
        temaPrincipal: (r[19] || '').trim(),
        oQueAmpliou: (r[20] || '').trim(),
        aindaPenso: (r[21] || '').trim(),
        queroConversar: (r[22] || '').trim(),
        capa: maxCols >= 24 ? (r[23] || '').trim() : '',
        progresso: maxCols >= 25 ? (r[24] || '').trim() : '',
        metaAno: maxCols >= 26 ? normalizarMetaAno_(r[25]) : '',
        prioridade: ''
      });
    }
  });

  // 2) Aba Pendentes (linha 3 em diante, cols A–G)
  let totalPendentes = 0;
  const sheetPend = ss.getSheetByName('Pendentes');
  if (sheetPend && sheetPend.getLastRow() >= 3) {
    const maxColsPend = Math.min(sheetPend.getMaxColumns(), 7);
    const vals = sheetPend.getRange(3, 1, sheetPend.getLastRow() - 2, maxColsPend).getValues();
    for (let i = 0; i < vals.length; i++) {
      const r = vals[i];
      const titulo = String(r[0] || '').trim();
      if (!titulo) continue;

      totalPendentes++;
      livros.push({
        id: 'Pendentes_' + (i + 3),
        aba: 'Pendentes',
        linha: i + 3,
        status: 'pendente',
        titulo: titulo,
        autor: String(r[1] || '').trim(),
        nacionalidade: '',
        inicio: '',
        termino: '',
        diasLeitura: '',
        anoPublicacao: toNumeroSeguro_(r[3]),
        formato: String(r[5] || 'Físico').trim(),
        paginas: toNumeroSeguro_(r[2]),
        horas: '',
        nota: '',
        recomenda: '',
        releria: '',
        bibVida: false,
        intEmocional: '',
        intIntelectual: '',
        ritmo: '',
        dificuldade: '',
        keywords: '',
        temaPrincipal: '',
        oQueAmpliou: '',
        aindaPenso: '',
        queroConversar: '',
        capa: '',
        progresso: '',
        metaAno: maxColsPend >= 7 ? normalizarMetaAno_(r[6]) : '',
        prioridade: String(r[4] || 'Média').trim()
      });
    }
  }

  // 3) Aba Citacoes (linha 2 em diante, cols A–G)
  const citacoes = [];
  const sheetCit = ss.getSheetByName('Citacoes');
  if (sheetCit && sheetCit.getLastRow() >= 2) {
    const valsCit = sheetCit.getRange(2, 1, sheetCit.getLastRow() - 1, Math.min(sheetCit.getMaxColumns(), 7)).getDisplayValues();
    for (let i = 0; i < valsCit.length; i++) {
      const r = valsCit[i];
      const texto = String(r[5] || '').trim();
      if (!texto) continue;
      citacoes.push({
        id: String(r[0] || ('cit_row_' + (i + 2))).trim(),
        chaveLivro: String(r[1] || '').trim(),
        titulo: String(r[2] || '').trim(),
        autor: String(r[3] || '').trim(),
        pagina: String(r[4] || '').trim(),
        citacao: texto,
        data: String(r[6] || '').trim()
      });
    }
  }

  return {
    abasLeitura: abasLeitura,
    stats: {
      totalLidos: totalLidos,
      totalLendo: totalLendo,
      totalPendentes: totalPendentes,
      totalAcervo: totalLidos + totalLendo + totalPendentes,
      totalPaginas: totalPaginas,
      totalMinutosAudio: totalMinutosAudio,
      totalBibVida: totalBibVida,
      autoresUnicos: Object.keys(autoresSet).length,
      paisesUnicos: Object.keys(nacSet).length,
      anoMaisAntigo: anoMaisAntigo < 9999 ? anoMaisAntigo : '',
      anoMaisRecente: anoMaisRecente > 0 ? anoMaisRecente : ''
    },
    livros: livros,
    citacoes: citacoes
  };
}

/* ================= ESCRITA / CRUD DE LIVROS ================= */

function salvarNovoPendente_(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Pendentes');
  if (!sheet) throw new Error('A aba "Pendentes" não foi encontrada.');

  const titulo = String(dados.titulo || '').trim();
  if (!titulo) throw new Error('O título do livro é obrigatório.');

  const autor = String(dados.autor || '').trim();
  const formato = String(dados.formato || 'Físico').trim();
  const paginas = (formato !== 'Audio' && dados.paginas) ? Number(dados.paginas) : '';
  const anoPub = dados.anoPublicacao ? Number(dados.anoPublicacao) : '';
  const prioridade = String(dados.prioridade || 'Média').trim();
  const metaAno = normalizarMetaAno_(dados.metaAno);

  const linha = encontrarProximaLinhaVaziaPendentes_(sheet);
  sheet.getRange(linha, 1, 1, 7).setValues([[
    titulo,
    autor,
    paginas,
    anoPub,
    prioridade,
    formato,
    metaAno
  ]]);

  return {
    sucesso: true,
    mensagem: '"' + titulo + '" adicionado em Pendentes (linha ' + linha + ')' + (metaAno ? ' • Meta ' + metaAno : '') + '!'
  };
}

function salvarNovoLivro(dados) {
  if (dados.destino === 'pendente' || dados.anoAba === 'Pendentes') {
    return salvarNovoPendente_(dados);
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(dados.anoAba);
  if (!sheet) throw new Error('A aba "' + dados.anoAba + '" não foi encontrada.');

  const linha = encontrarProximaLinhaVazia_(sheet);
  const dataInicio = parseDataIso_(dados.inicio);

  sheet.getRange(linha, 1, 1, 4).setValues([[
    String(dados.titulo || '').trim(),
    String(dados.autor || '').trim(),
    String(dados.nacionalidade || '').trim(),
    dataInicio
  ]]);

  if (dataInicio) {
    sheet.getRange(linha, 4).setNumberFormat('dd/MM/yyyy');
  }
  sheet.getRange(linha, 6).setNumberFormat('0');

  const formato = String(dados.formato || 'Físico').trim();
  const paginas = (formato !== 'Audio' && dados.paginas) ? Number(dados.paginas) : '';
  const horas = (formato === 'Audio' && dados.horas) ? String(dados.horas).trim() : '';
  const anoPub = dados.anoPublicacao ? Number(dados.anoPublicacao) : '';

  sheet.getRange(linha, 7, 1, 4).setValues([[
    anoPub,
    formato,
    paginas,
    horas
  ]]);

  if (dados.capa && String(dados.capa).trim() !== '') {
    sheet.getRange(linha, 24).setValue(String(dados.capa).trim().replace(/^http:\/\//i, 'https://'));
  }

  const metaAno = normalizarMetaAno_(dados.metaAno);
  if (metaAno) {
    sheet.getRange(linha, 26).setValue(metaAno);
  }

  let avisoPendente = '';
  if (!dados.ignorarAutoRemocaoPendentes) {
    if (removerDePendentesPorTitulo_(dados.titulo)) {
      avisoPendente = ' (removido de Pendentes!)';
    }
  }

  return {
    sucesso: true,
    mensagem: '"' + String(dados.titulo || '').trim() + '" adicionado na aba ' + dados.anoAba + ' (linha ' + linha + ')!' + avisoPendente
  };
}

/**
 * Edita os dados cadastrais de um livro existente (abas anuais, '2019 e anteriores' ou 'Pendentes')
 * preservando a coluna F (fórmula de dias de leitura) e validando a linha antes de sobrescrever.
 */
function editarLivro(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const nomeAba = String(dados.aba || '').trim();
  const sheet = ss.getSheetByName(nomeAba);
  if (!sheet) throw new Error('A aba "' + nomeAba + '" não foi encontrada.');

  const linha = Number(dados.linha);
  const linhaMin = nomeAba === 'Pendentes' ? 3 : 4;
  if (!linha || linha < linhaMin) throw new Error('Linha inválida para edição.');

  const titulo = String(dados.titulo || '').trim();
  if (!titulo) throw new Error('O título do livro é obrigatório.');

  // Blindagem contra deslocamento de linhas na planilha
  if (dados.tituloOriginal) {
    const atualNaPlanilha = String(sheet.getRange(linha, 1).getValue() || '').trim();
    if (normalizarTexto_(atualNaPlanilha) !== normalizarTexto_(dados.tituloOriginal)) {
      throw new Error('A linha deste livro mudou na planilha. Toque em ↻ para sincronizar antes de editar.');
    }
  }

  const autor = String(dados.autor || '').trim();
  const formato = String(dados.formato || 'Físico').trim();
  const anoPub = dados.anoPublicacao ? Number(dados.anoPublicacao) : '';

  if (nomeAba === 'Pendentes') {
    const paginasPend = (formato !== 'Audio' && dados.paginas) ? Number(dados.paginas) : '';
    const prioridade = String(dados.prioridade || 'Média').trim();
    sheet.getRange(linha, 1, 1, 6).setValues([[
      titulo,
      autor,
      paginasPend,
      anoPub,
      prioridade,
      formato
    ]]);
    if (dados.metaAno !== undefined) {
      sheet.getRange(linha, 7).setValue(normalizarMetaAno_(dados.metaAno));
    }
    return {
      sucesso: true,
      mensagem: '"' + titulo + '" atualizado em Pendentes!'
    };
  }

  const nacionalidade = String(dados.nacionalidade || '').trim();
  sheet.getRange(linha, 1, 1, 3).setValues([[titulo, autor, nacionalidade]]);

  if (nomeAba === '2019 e anteriores') {
    sheet.getRange(linha, 4).setValue(String(dados.inicio || '').trim());
  } else {
    const dataInicio = parseDataIso_(dados.inicio);
    const cellIni = sheet.getRange(linha, 4);
    cellIni.setValue(dataInicio);
    if (dataInicio) cellIni.setNumberFormat('dd/MM/yyyy');

    const dataTermino = parseDataIso_(dados.termino);
    const cellFim = sheet.getRange(linha, 5);
    cellFim.setValue(dataTermino);
    if (dataTermino) cellFim.setNumberFormat('dd/MM/yyyy');

    sheet.getRange(linha, 6).setNumberFormat('0');
  }

  const paginas = (formato !== 'Audio' && dados.paginas) ? Number(dados.paginas) : '';
  const horas = (formato === 'Audio' && dados.horas) ? String(dados.horas).trim() : '';
  sheet.getRange(linha, 7, 1, 4).setValues([[
    anoPub,
    formato,
    paginas,
    horas
  ]]);

  if (dados.capa !== undefined) {
    const urlCapa = String(dados.capa || '').trim().replace(/^http:\/\//i, 'https://');
    sheet.getRange(linha, 24).setValue(urlCapa);
  }

  if (dados.metaAno !== undefined) {
    sheet.getRange(linha, 26).setValue(normalizarMetaAno_(dados.metaAno));
  }

  return {
    sucesso: true,
    mensagem: '"' + titulo + '" atualizado na aba ' + nomeAba + '!'
  };
}

function salvarConclusao(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(dados.anoAba);
  if (!sheet) throw new Error('Aba não encontrada.');

  const linha = Number(dados.linha);
  const dataTermino = parseDataIso_(dados.termino);
  const nota = dados.nota ? Number(dados.nota) : '';

  sheet.getRange(linha, 5).setValue(dataTermino).setNumberFormat('dd/MM/yyyy');
  sheet.getRange(linha, 6).setNumberFormat('0');
  sheet.getRange(linha, 11).setValue(nota);

  return {
    sucesso: true,
    mensagem: '"' + dados.titulo + '" concluído com sucesso!'
  };
}

function salvarAvaliacao(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(dados.anoAba);
  if (!sheet) throw new Error('Aba não encontrada.');

  const linha = Number(dados.linha);
  const valoresLW = [[
    dados.recomenda || '',
    dados.releria || '',
    Boolean(dados.bibVida),
    dados.intEmocional ? Number(dados.intEmocional) : '',
    dados.intIntelectual ? Number(dados.intIntelectual) : '',
    dados.ritmo || '',
    dados.dificuldade ? Number(dados.dificuldade) : '',
    String(dados.keywords || '').trim(),
    String(dados.temaPrincipal || '').trim(),
    String(dados.oQueAmpliou || '').trim(),
    dados.aindaPenso || '',
    dados.queroConversar || ''
  ]];

  sheet.getRange(linha, 12, 1, 12).setValues(valoresLW);

  return {
    sucesso: true,
    mensagem: 'Avaliação de "' + dados.titulo + '" salva na aba ' + dados.anoAba + '!'
  };
}

function salvarCapaLivro(nomeAba, linha, urlCapa) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(nomeAba);
  if (!sheet) throw new Error('Aba "' + nomeAba + '" não encontrada.');

  const urlLimpa = String(urlCapa || '').trim().replace(/^http:\/\//i, 'https://');
  sheet.getRange(Number(linha), 24).setValue(urlLimpa);
  return urlLimpa;
}

function salvarProgressoLivro(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(dados.anoAba);
  if (!sheet) throw new Error('Aba não encontrada.');

  const linha = Number(dados.linha);
  sheet.getRange(linha, 25).setValue(String(dados.progresso || '').trim());

  return {
    sucesso: true,
    mensagem: 'Progresso atualizado!'
  };
}

function salvarMetaLivro(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const nomeAba = String(dados.aba || '').trim();
  const sheet = ss.getSheetByName(nomeAba);
  if (!sheet) throw new Error('Aba "' + nomeAba + '" não encontrada.');

  const linha = Number(dados.linha);
  const linhaMin = nomeAba === 'Pendentes' ? 3 : 4;
  if (!linha || linha < linhaMin) throw new Error('Linha inválida.');

  if (dados.titulo) {
    const atual = String(sheet.getRange(linha, 1).getValue() || '').trim();
    if (normalizarTexto_(atual) !== normalizarTexto_(dados.titulo)) {
      throw new Error('A linha deste livro mudou na planilha. Toque em ↻ para sincronizar.');
    }
  }

  const colMeta = nomeAba === 'Pendentes' ? 7 : 26;
  const valor = normalizarMetaAno_(dados.metaAno);
  sheet.getRange(linha, colMeta).setValue(valor);

  const tit = String(dados.titulo || 'Livro').trim();
  return {
    sucesso: true,
    metaAno: valor,
    mensagem: valor ? ('"' + tit + '" entrou na Meta de ' + valor + '!') : ('"' + tit + '" removido da Meta.')
  };
}

function iniciarLivroPendente(dados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetPend = ss.getSheetByName('Pendentes');

  if (dados.metaAno === undefined && sheetPend && dados.linhaPendente) {
    const linhaP = Number(dados.linhaPendente);
    const tituloNaLinha = String(sheetPend.getRange(linhaP, 1).getValue() || '').trim();
    if (normalizarTexto_(tituloNaLinha) === normalizarTexto_(dados.titulo) && sheetPend.getMaxColumns() >= 7) {
      dados.metaAno = normalizarMetaAno_(sheetPend.getRange(linhaP, 7).getValue());
    }
  }

  dados.ignorarAutoRemocaoPendentes = true;
  const res = salvarNovoLivro(dados);

  let removido = false;
  if (sheetPend && dados.linhaPendente) {
    const linha = Number(dados.linhaPendente);
    const tituloNaLinha = String(sheetPend.getRange(linha, 1).getValue() || '').trim();
    if (normalizarTexto_(tituloNaLinha) === normalizarTexto_(dados.titulo)) {
      sheetPend.deleteRow(linha);
      removido = true;
    } else {
      removido = removerDePendentesPorTitulo_(dados.titulo);
    }
  }

  return {
    sucesso: true,
    mensagem: res.mensagem + (removido ? ' Removido de Pendentes!' : '')
  };
}

/* ================= ESTÚDIO DE STORY (2027) ================= */

function getAssetsStory2027() {
  const folder = DriveApp.getFolderById(getSecret_('PASTA_STORY_ID', true));
  const files = folder.getFiles();
  const esperados = {
    'fundo.png': 'fundo',
    'flor.png': 'flor',
    'fisico.png': 'fisico',
    'ebook.png': 'ebook',
    'audio.png': 'audio',
    'aprovado.png': 'aprovado',
    'reprovado.png': 'reprovado'
  };

  const assets = {};
  while (files.hasNext()) {
    const file = files.next();
    const nome = file.getName().toLowerCase().trim();
    if (esperados[nome]) {
      const blob = file.getBlob();
      const mime = blob.getContentType() || 'image/png';
      assets[esperados[nome]] = 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes());
    }
  }

  const faltando = Object.keys(esperados).filter(k => !assets[esperados[k]]);
  return { assets: assets, faltando: faltando };
}

function buscarImagemBase64(url) {
  if (!url) return '';
  try {
    const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (resp.getResponseCode() !== 200) return '';
    const blob = resp.getBlob();
    const mime = blob.getContentType() || 'image/jpeg';
    return 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes());
  } catch (e) {
    return '';
  }
}

/* ================= INTELIGÊNCIA ARTIFICIAL (GEMINI) ================= */

function chamarGemini35_(parts, temperature) {
  const apiKey = getSecret_('GEMINI_API_KEY', true);
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(apiKey);
  const payload = {
    contents: [{ parts: parts }],
    generationConfig: {
      temperature: typeof temperature === 'number' ? temperature : 0.2,
      responseMimeType: 'application/json'
    }
  };

  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = resp.getResponseCode();
  const bodyText = resp.getContentText();
  if (code !== 200) {
    let detalhe = bodyText.substring(0, 160);
    try {
      const errObj = JSON.parse(bodyText);
      if (errObj.error && errObj.error.message) detalhe = errObj.error.message;
    } catch (e) {}
    throw new Error('Gemini (' + code + '): ' + detalhe);
  }

  const json = JSON.parse(bodyText);
  const texto = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts && json.candidates[0].content.parts[0]
    ? json.candidates[0].content.parts[0].text
    : '{}';
  return JSON.parse(texto.replace(/```json|```/gi, '').trim());
}

function identificarLivroPelaCapa_(dados) {
  const raw = String(dados.imagemBase64 || '').trim();
  if (!raw) throw new Error('Nenhuma imagem recebida.');

  const b64 = raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const prompt = 'Analise esta foto de capa de livro. Retorne APENAS um JSON válido com as chaves "titulo" e "autor", exatamente no idioma/edição que aparece na capa (sem subtítulos longos). Se não for um livro, retorne {"titulo":"","autor":""}.';

  const parsed = chamarGemini35_([
    { text: prompt },
    { inlineData: { mimeType: 'image/jpeg', data: b64 } }
  ], 0.1);

  return {
    titulo: String(parsed.titulo || '').trim(),
    autor: String(parsed.autor || '').trim()
  };
}

function consultarCuradorIA_(dados) {
  const modo = String(dados.modo || 'vibe');
  const lidos = dados.lidosRecentes || [];
  const pendentes = dados.pendentes || [];
  const excluir = String(dados.excluir || '').trim();

  let objetivo = '';
  let blocoExtra = '';

  if (modo === 'vibe') {
    objetivo = 'Escolha EXATAMENTE 3 livros DA LISTA DE PENDENTES que conversem muito bem com o que o leitor mais gostou nas leituras recentes. Use os títulos e autores exatos da lista de pendentes.';
    blocoExtra = 'FILA DE PENDENTES DO LEITOR:\n' + JSON.stringify(pendentes) + '\n\n';
  } else if (modo === 'contraste') {
    objetivo = 'Escolha EXATAMENTE 3 livros DA LISTA DE PENDENTES que quebrem o padrão das últimas leituras para evitar monotonia. Use os títulos e autores exatos da lista de pendentes.';
    blocoExtra = 'FILA DE PENDENTES DO LEITOR:\n' + JSON.stringify(pendentes) + '\n\n';
  } else {
    objetivo = 'Sugira EXATAMENTE 5 livros NOVOS que NÃO estejam na lista de exclusão abaixo: 3 muito alinhados ao gosto do leitor e 2 apostas ousadas fora da curva.';
    blocoExtra = excluir
      ? 'LISTA DE EXCLUSÃO (JÁ LIDOS OU NA FILA — PROIBIDO SUGERIR QUALQUER UM DESTES):\n' + excluir + '\n\n'
      : '';
  }

  const prompt =
    'Você é um Barista Literário experiente, caloroso e direto, conversando em português do Brasil.\n' +
    'OBJETIVO: ' + objetivo + '\n\n' +
    'ÚLTIMAS LEITURAS DO LEITOR:\n' + JSON.stringify(lidos) + '\n\n' +
    blocoExtra +
    'Retorne APENAS um JSON válido neste formato exato:\n' +
    '{"resumoPerfil":"1 frase curta resumindo a fase literária atual do leitor","sugestoes":[{"titulo":"...","autor":"...","motivo":"2 frases curtas explicando por que esta leitura faz sentido agora","daFila":true}]}';

  const parsed = chamarGemini35_([{ text: prompt }], 0.65);
  return {
    resumoPerfil: String(parsed.resumoPerfil || '').trim(),
    sugestoes: Array.isArray(parsed.sugestoes) ? parsed.sugestoes.slice(0, 5) : []
  };
}

/* ================= PROXIES DE BUSCA (APPLE BOOKS & MEC LIVROS) ================= */

function buscarAppleBooks_(termo, isbn) {
  const isbnLimpo = String(isbn || '').replace(/[^0-9Xx]/g, '');
  const q = String(termo || '').trim();
  const urls = [];

  if (/^\d{10}(\d{3})?$|^\d{9}[Xx]$/.test(isbnLimpo)) {
    urls.push('https://itunes.apple.com/lookup?isbn=' + encodeURIComponent(isbnLimpo) + '&country=br');
  }
  if (q) {
    urls.push('https://itunes.apple.com/search?term=' + encodeURIComponent(q) + '&country=br&media=ebook&limit=6');
  } else if (isbnLimpo) {
    urls.push('https://itunes.apple.com/search?term=' + encodeURIComponent(isbnLimpo) + '&country=br&media=ebook&limit=6');
  }

  for (let u = 0; u < urls.length; u++) {
    try {
      const resp = UrlFetchApp.fetch(urls[u], { muteHttpExceptions: true });
      if (resp.getResponseCode() !== 200) continue;
      const json = JSON.parse(resp.getContentText() || '{}');
      const results = Array.isArray(json.results) ? json.results : [];
      if (!results.length) continue;

      return results.slice(0, 6).map(item => {
        const ano = item.releaseDate ? String(item.releaseDate).substring(0, 4) : '';
        const art = String(item.artworkUrl100 || item.artworkUrl60 || '')
          .replace(/^http:\/\//i, 'https://')
          .replace(/\/\d+x\d+bb\./i, '/600x600bb.');
        return {
          titulo: String(item.trackName || item.collectionName || '').trim(),
          autor: String(item.artistName || '').trim(),
          editora: '',
          ano: /^\d{4}$/.test(ano) ? ano : '',
          paginas: '',
          capa: art
        };
      }).filter(item => item.titulo);
    } catch (e) {}
  }

  return [];
}

function extrairTokensTitulo_(str) {
  const stop = {
    o: 1, a: 1, os: 1, as: 1, de: 1, da: 1, do: 1, das: 1, dos: 1,
    e: 1, em: 1, no: 1, na: 1, nos: 1, nas: 1, um: 1, uma: 1, uns: 1, umas: 1,
    por: 1, para: 1, com: 1, sem: 1, the: 1, of: 1, and: 1, in: 1
  };
  return normalizarTexto_(str)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t && !stop[t]);
}

function avaliarMatchMec_(candTitle, candAuthors, alvoNorm, alvoCurtoNorm, tokensAlvo, sobrenomeAutor) {
  const candNorm = normalizarTexto_(candTitle);
  if (!candNorm) return 0;

  let score = 0;
  if (candNorm === alvoNorm || candNorm === alvoCurtoNorm) {
    score = 1.0;
  } else if (alvoCurtoNorm.length >= 4 && (candNorm.indexOf(alvoCurtoNorm) !== -1 || alvoNorm.indexOf(candNorm) !== -1)) {
    score = 0.9;
  } else if (tokensAlvo.length) {
    const candTokens = extrairTokensTitulo_(candTitle);
    let hits = 0;
    for (let t = 0; t < tokensAlvo.length; t++) {
      if (candTokens.indexOf(tokensAlvo[t]) !== -1) hits++;
    }
    score = hits / tokensAlvo.length;
  }

  if (score > 0 && sobrenomeAutor && Array.isArray(candAuthors) && candAuthors.length) {
    const autStr = normalizarTexto_(candAuthors.join(' '));
    if (autStr.indexOf(sobrenomeAutor) !== -1) {
      score = Math.min(1.0, score + 0.12);
    } else if (score < 0.95) {
      score = score * 0.7;
    }
  }
  return score;
}

function verificarMecLivros_(titulo, autor) {
  const limpo = String(titulo || '').trim();
  const urlBusca = 'https://meclivros.mec.gov.br/search?search=' + encodeURIComponent(limpo);
  if (!limpo) return { encontrado: false, verificado: false, url: 'https://meclivros.mec.gov.br/' };

  const consultas = [limpo];
  const tituloCurto = limpo.split(/\s*[:\-—]\s*/)[0].trim();
  if (tituloCurto && tituloCurto.length >= 3 && tituloCurto !== limpo) {
    consultas.push(tituloCurto);
  }

  const alvoNorm = normalizarTexto_(limpo);
  const alvoCurtoNorm = normalizarTexto_(tituloCurto || limpo);
  const tokensAlvo = extrairTokensTitulo_(tituloCurto || limpo);
  const primeiroAutor = normalizarTexto_(String(autor || '').split(/,| e | & /i)[0]).replace(/[^a-z0-9\s]/g, '').trim();
  const sobrenomeAutor = primeiroAutor ? primeiroAutor.split(/\s+/).pop() : '';

  const reqOpts = {
    muteHttpExceptions: true,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'pt-BR,pt;q=0.9',
      'Referer': 'https://meclivros.mec.gov.br/'
    }
  };

  let verificado = false;

  for (let c = 0; c < consultas.length; c++) {
    const qEnc = encodeURIComponent(consultas[c]);
    const endpoints = [
      { tipo: 'books', url: 'https://meclivros.mec.gov.br/api/backend/books/search?query=' + qEnc + '&page=1&limit=8' },
      { tipo: 'suggestions', url: 'https://meclivros.mec.gov.br/api/backend/search/suggestions?query=' + qEnc + '&limit=8' }
    ];

    for (let e = 0; e < endpoints.length; e++) {
      try {
        const resp = UrlFetchApp.fetch(endpoints[e].url, reqOpts);
        if (resp.getResponseCode() !== 200) continue;
        verificado = true;

        const json = JSON.parse(resp.getContentText() || '{}');
        const candidatos = endpoints[e].tipo === 'books'
          ? (Array.isArray(json.books) ? json.books : []).map(b => ({ id: b.id, texto: b.title || '', autores: b.authors || [] }))
          : (Array.isArray(json.suggestions) ? json.suggestions : [])
              .filter(s => s && s.id && (!s.type || s.type === 'book'))
              .map(s => ({ id: s.id, texto: s.text || s.title || '', autores: [] }));

        if (!candidatos.length) continue;

        let melhor = null;
        let melhorScore = 0;
        for (let i = 0; i < candidatos.length; i++) {
          const cand = candidatos[i];
          const sc = avaliarMatchMec_(cand.texto, cand.autores, alvoNorm, alvoCurtoNorm, tokensAlvo, sobrenomeAutor);
          if (sc > melhorScore) {
            melhorScore = sc;
            melhor = cand;
          }
        }

        if (melhor && melhorScore >= 0.75) {
          return {
            encontrado: true,
            verificado: true,
            id: melhor.id,
            tituloMec: melhor.texto,
            url: 'https://meclivros.mec.gov.br/search/view-work?id=' + encodeURIComponent(String(melhor.id))
          };
        }
      } catch (err) {}
    }
  }

  return { encontrado: false, verificado: verificado, url: urlBusca };
}

/* ================= BANCO & SCANNER DE CITAÇÕES ================= */

function montarChaveLivro_(titulo, autor) {
  return normalizarTexto_(titulo) + '|' + normalizarTexto_(autor);
}

function garantirAbaCitacoes_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('Citacoes');
  if (!sheet) {
    sheet = ss.insertSheet('Citacoes');
    sheet.getRange(1, 1, 1, 7).setValues([['ID', 'ChaveLivro', 'Titulo', 'Autor', 'Pagina', 'Citacao', 'Data']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function salvarCitacao_(dados) {
  const titulo = String(dados.titulo || '').trim();
  const autor = String(dados.autor || '').trim();
  const pagina = String(dados.pagina || '').trim();
  const citacao = String(dados.citacao || '').trim();

  if (!titulo) throw new Error('Título do livro não informado.');
  if (!citacao) throw new Error('Digite ou escaneie o texto da citação antes de salvar.');

  const sheet = garantirAbaCitacoes_();
  const id = 'cit_' + new Date().getTime() + '_' + Math.floor(Math.random() * 1000);
  const chaveLivro = montarChaveLivro_(titulo, autor);
  const dataHoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy');

  const novaLinha = Math.max(sheet.getLastRow() + 1, 2);
  sheet.getRange(novaLinha, 1, 1, 7).setNumberFormat('@').setValues([[
    id,
    chaveLivro,
    titulo,
    autor,
    pagina,
    citacao,
    dataHoje
  ]]);

  return {
    sucesso: true,
    item: {
      id: id,
      chaveLivro: chaveLivro,
      titulo: titulo,
      autor: autor,
      pagina: pagina,
      citacao: citacao,
      data: dataHoje
    },
    mensagem: 'Citação salva com sucesso!'
  };
}

function excluirCitacao_(dados) {
  const idAlvo = String(dados.id || '').trim();
  if (!idAlvo) throw new Error('ID da citação não informado.');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Citacoes');
  if (!sheet || sheet.getLastRow() < 2) {
    return { sucesso: true, id: idAlvo, mensagem: 'Citação removida.' };
  }

  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === idAlvo) {
      sheet.deleteRow(i + 2);
      return { sucesso: true, id: idAlvo, mensagem: 'Citação removida!' };
    }
  }

  return { sucesso: true, id: idAlvo, mensagem: 'Citação já não estava na planilha.' };
}

function transcreverCitacao_(dados) {
  const raw = String(dados.imagemBase64 || '').trim();
  if (!raw) throw new Error('Nenhuma imagem recebida para transcrição.');

  const mimeMatch = raw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const b64 = raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

  const prompt =
    'Você é um assistente de transcrição literária precisa. Analise esta foto de página de livro físico ou print de tela de e-book/Kindle.\n' +
    'Regras:\n' +
    '1. Se houver um trecho grifado, sublinhado, destacado ou selecionado, transcreva APENAS esse trecho destacado.\n' +
    '2. Caso não haja destaque específico, transcreva o parágrafo ou passagem literária principal visível.\n' +
    '3. Corrija quebras de linha artificiais no meio das frases e junte palavras hifenizadas na quebra de linha (ex.: "pa-\\nlavra" -> "palavra"), mantendo a pontuação e o idioma originais exatamente fiéis ao livro.\n' +
    '4. Ignore cabeçalhos, rodapés, barra de status do celular, bateria, hora, menus de aplicativo e marcas d\'água.\n' +
    '5. Se o número da página, posição (ex.: "pos. 1240") ou porcentagem do e-book estiver visível, preencha o campo "pagina" de forma curta (ex.: "142" ou "pos. 1240"); caso contrário, deixe "".\n' +
    'Retorne APENAS um JSON válido neste formato exato: {"citacao":"texto limpo aqui","pagina":""}';

  const parsed = chamarGemini35_([
    { text: prompt },
    { inlineData: { mimeType: mimeType, data: b64 } }
  ], 0.15);

  return {
    citacao: String(parsed.citacao || '').trim(),
    pagina: String(parsed.pagina || '').trim()
  };
}


