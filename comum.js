/* =====================================================
   ThyroDimona — código comum aos três laudos
   - Configurações do médico (nome, especialidade, CRM/RQE)
   - Assinatura e carimbo no laudo (imagem guardada só neste navegador)
   - Impressão nativa (Imprimir / Salvar como PDF)
   - Pequenos utilitários usados pelas telas
===================================================== */
(function () {
  'use strict';

  const CFG_KEY = 'thyrodimona_config_v1';
  const PADRAO = {
    nome: 'DRA. DIMONA MACÊDO',
    qual: 'Endocrinologista',
    crm: 'CRM-BA 27.596 / RQE 17.530',
    executante: 'DRA. DIMONA MACÊDO',
    img: '',            // PNG (data URL) da assinatura + carimbo, já sem fundo
    largura: 55,        // mm
    sobreposicao: 3,    // mm que a imagem desce sobre a linha de assinatura
    horizontal: 0,      // mm (negativo = esquerda)
    assinarPadrao: true, // marcar "Incluir assinatura e carimbo" em todo laudo novo
    ocultarTexto: false, // esconder linha, nome e CRM abaixo da imagem (quando a imagem já tem carimbo)
    // Estilo "como no FLUXUS": carimbo em texto acima da linha, nome completo abaixo
    estilo: 'fluxus',   // 'fluxus' ou 'imagem'
    carimboNome: 'Dra. Dimona Macêdo',
    carimboCrm: 'CRM-BA 27596 / RQE 17530',
    nomeCompleto: 'DIMONA MACÊDO MARIANO COSTA',
    linhaInferior: '',  // linha abaixo do nome completo (o CRM já está no carimbo)
    rubricaLargura: 24,  // mm: largura da rubrica sobre o carimbo (estilo fluxus)
    rubricaSobre: 10,    // mm que a rubrica desce sobre o carimbo
    condutaPadrao: true, // incluir a coluna de conduta (ACR) na tabela TI-RADS do laudo novo
    linfoCurto: 10,      // mm: eixo curto que sugere linfonodo suspeito
    linfoCurtoII: 11,    // mm: idem no nível II (jugulodigástrico)
    icp: false           // linha "Assinado digitalmente (ICP-Brasil)": só se o PDF for assinado com certificado
  };

  let cache = null;
  let imgUrl = null; // blob: URL da imagem (evita copiar a imagem inteira a cada render)

  function config() {
    if (!cache) {
      let salvo = {};
      try { salvo = JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {}; } catch (e) { salvo = {}; }
      if (salvo.linhaInferior === 'CRM-BA 27596 · Endocrinologia') salvo.linhaInferior = ''; // repetia o CRM do carimbo
      cache = Object.assign({}, PADRAO, salvo);
      // rubrica guardada no servidor (só existe no site com login); a imagem cadastrada neste navegador tem preferência
      if (!cache.img && rubricaServidor) cache.img = rubricaServidor;
    }
    return cache;
  }

  /* Rubrica do servidor: o arquivo rubrica.png fica só no servidor com login, nunca no GitHub. */
  let rubricaServidor = '';
  fetch('rubrica.png', { cache: 'no-cache', credentials: 'same-origin' })
    .then(r => (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) ? r.blob() : null)
    .then(b => {
      if (!b) return;
      const leitor = new FileReader();
      leitor.onload = () => {
        rubricaServidor = leitor.result;
        cache = null;
        if (imgUrl) { URL.revokeObjectURL(imgUrl); imgUrl = null; }
        const pronto = () => { prepararCheckbox(); if (typeof window.render === 'function') window.render(); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(pronto, 0)); else pronto();
      };
      leitor.readAsDataURL(b);
    })
    .catch(() => {});

  function salvarConfig(novo) {
    const c = Object.assign({}, config(), novo);
    const guardar = Object.assign({}, c);
    if (rubricaServidor && guardar.img === rubricaServidor) guardar.img = ''; // a do servidor não é copiada para o navegador
    localStorage.setItem(CFG_KEY, JSON.stringify(guardar)); // pode lançar QuotaExceededError
    cache = c;
    if (imgUrl) { URL.revokeObjectURL(imgUrl); imgUrl = null; }
  }

  function dataUrlParaBlobUrl(dataUrl) {
    const [cab, b64] = dataUrl.split(',');
    const mime = (cab.match(/data:([^;]+)/) || [])[1] || 'image/png';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  }

  function urlImagem() {
    const c = config();
    if (!c.img) return '';
    if (!imgUrl) { try { imgUrl = dataUrlParaBlobUrl(c.img); } catch (e) { imgUrl = c.img; } }
    return imgUrl;
  }

  /* ---------- Campos da tela ---------- */
  function setCampo(id, v) { const el = document.getElementById(id); if (el) el.value = v; }

  function aplicarConfigNosCampos() {
    const c = config();
    setCampo('executante', c.executante || c.nome);
    setCampo('sig-name', c.nome);
    setCampo('sig-qual', c.qual);
    setCampo('sig-crmrqe', c.crm);
  }

  function prepararCheckbox() {
    const chk = document.getElementById('td-assinar');
    if (!chk) return;
    const c = config();
    const temImg = c.estilo === 'fluxus' || !!c.img;
    chk.disabled = !temImg;
    chk.checked = temImg && c.assinarPadrao;
    const row = document.getElementById('td-assinar-row');
    if (row) {
      let aviso = row.querySelector('.td-aviso');
      if (!aviso) { aviso = document.createElement('span'); aviso.className = 'td-aviso'; row.querySelector('label').after(aviso); }
      aviso.textContent = temImg ? '' : 'Nenhuma imagem cadastrada.';
    }
  }

  /** Chamado no início do init() e no limparForm() de cada tela. */
  function iniciarPagina() {
    aplicarConfigNosCampos();
    prepararCheckbox();
  }

  /** HTML da assinatura para o bloco de assinatura do laudo ('' se desligada). */
  function assinaturaHTML() {
    const c = config();
    const chk = document.getElementById('td-assinar');
    const disponivel = c.estilo === 'fluxus' || !!c.img;
    const ligada = chk ? chk.checked : (c.assinarPadrao && disponivel);
    if (!ligada || !disponivel) return '';
    if (c.estilo === 'fluxus') return blocoFluxus(c, urlImagem());
    if (c.ocultarTexto) return `<img class="td-assinatura td-sem-texto" src="${urlImagem()}" alt="" style="width:${c.largura}mm;left:${c.horizontal}mm">`;
    return `<img class="td-assinatura" src="${urlImagem()}" alt="" style="width:${c.largura}mm;left:${c.horizontal}mm;margin-bottom:-${c.sobreposicao}mm">`;
  }

  /** Bloco de assinatura igual ao dos documentos do FLUXUS. */
  function blocoFluxus(c, src) {
    const rub = (c.img && src)
      ? `<img class="td-fx-rubrica" src="${src}" alt="" style="width:${c.rubricaLargura}mm;margin-bottom:-${c.rubricaSobre}mm;left:${c.horizontal}mm">`
      : '';
    return `<div class="td-fluxus td-sem-texto">` + rub
      + `<div class="td-fx-carimbo">`
      + `<div class="td-fx-nome">${esc(c.carimboNome)}</div>`
      + (c.qual ? `<div>${esc(c.qual)}</div>` : '')
      + (c.carimboCrm ? `<div>${esc(c.carimboCrm)}</div>` : '')
      + (c.icp ? `<div class="td-fx-icp">Assinado digitalmente (ICP-Brasil) - validar.iti.gov.br</div>` : '')
      + `</div><div class="td-fx-linha"></div>`
      + `<div class="td-fx-completo">${esc(c.nomeCompleto)}</div>`
      + (c.linhaInferior ? `<div class="td-fx-sub">${esc(c.linhaInferior)}</div>` : '')
      + `</div>`;
  }

  /** Data de hoje no fuso do computador (toISOString usa UTC e vira o dia após 21h no Brasil). */
  function hoje() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** Depois de abrir um exame salvo: transforma-o num exame novo (controle, retorno). */
  function virarNovoExame() {
    document._currentPatId = null;
    setCampo('data', hoje());
    restaurarComparacao(null); // o exame de origem vira o anterior a comparar
    if (typeof window.render === 'function') window.render();
    aviso('📄 Exame novo criado a partir do anterior. Atualize os dados e salve.');
  }

  /* ---------- Impressão ---------- */
  /** Sexo é obrigatório: muda a referência de volume e sai no laudo. Devolve false (e leva ao campo) se faltar. */
  function exigirSexo() {
    const el = document.getElementById('sexo');
    if (!el || el.value) return true;
    if (typeof window.setTab === 'function') window.setTab(0);
    el.focus(); el.scrollIntoView({ block: 'center' });
    erro('Selecione o sexo do paciente antes de imprimir ou copiar o laudo.');
    return false;
  }

  function imprimir() {
    if (!exigirSexo()) return;
    const pac = document.getElementById('paciente');
    if (pac && !pac.value.trim() && !confirm('O nome do paciente está vazio. Imprimir mesmo assim?')) return;
    window.print();
  }

  /* ---------- Avisos ---------- */
  function aviso(msg, tipo) {
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', () => aviso(msg, tipo)); return; }
    toast(msg, tipo);
  }

  /* ---------- Google Drive: falha ao salvar ---------- */
  function driveFalhou(status) {
    if (status === 401 || status === 403) {
      try { gdriveToken = null; } catch (e) { /* variável da própria tela */ }
      const btn = document.getElementById('btn-drive-connect');
      if (btn) {
        btn.textContent = '☁️ Reconectar Drive';
        btn.style.borderColor = 'var(--warn)';
        btn.style.color = 'var(--warn)';
        btn.onclick = function () { window.conectarDrive(); };
        btn.title = 'A conexão com o Google Drive expirou';
      }
      aviso('⚠️ Salvo só neste computador: a conexão com o Google Drive expirou. Clique em "Reconectar Drive".');
    } else {
      aviso('⚠️ Salvo só neste computador: o Google Drive recusou o envio (erro ' + status + ').');
    }
  }

  /* ---------- Chips ---------- */
  /** "Nenhum" exclui os demais chips do grupo, e vice-versa. */
  function nenhumExclusivo(state, id, container) {
    if (!state[id]) return;
    const ehNenhum = /_nenhum$/.test(id);
    Object.keys(state).forEach(k => {
      if (k === id) return;
      if (ehNenhum || /_nenhum$/.test(k)) state[k] = false;
    });
    if (container) container.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', !!state[c.dataset.id]));
  }

  /** Rótulos dos chips marcados (sem "Nenhum"), para o laudo. */
  function rotulosChips(containerId, state) {
    const cont = document.getElementById(containerId);
    if (!cont || !state) return '';
    return Array.from(cont.querySelectorAll('.chip'))
      .filter(c => state[c.dataset.id] && !/_nenhum$/.test(c.dataset.id))
      .map(c => c.textContent.trim())
      .join(', ');
  }

  /* ---------- Conclusão ---------- */
  const LINHAS_NORMAIS = ['Tireoide de aspecto ultrassonográfico normal.', 'Exame de aspecto ultrassonográfico normal.'];

  /** Tira "aspecto normal" da conclusão quando ela (ou a descrição) traz uma alteração. */
  function tirarNormalContraditorio(ta, alteracoes, haAlteracao) {
    if (!ta) return false;
    const linhas = ta.value.split('\n');
    if (!linhas.some(l => LINHAS_NORMAIS.includes(l.trim()))) return false;
    const conjunto = new Set(alteracoes);
    if (!haAlteracao && !linhas.some(l => conjunto.has(l.trim()))) return false;
    ta.value = linhas.filter(l => !LINHAS_NORMAIS.includes(l.trim())).join('\n');
    return true;
  }

  /** Liga/desliga uma linha na conclusão sem apagar o resto do texto. */
  function alternarLinhaConclusao(rotulo, ligada, ehNormal) {
    const ta = document.getElementById('concl-text');
    if (!ta) return;
    const linha = /[.!?]$/.test(rotulo) ? rotulo : rotulo + '.';
    let linhas = ta.value.split('\n').map(l => l.trim()).filter(Boolean);
    if (ligada) {
      if (!ehNormal) linhas = linhas.filter(l => !LINHAS_NORMAIS.includes(l));
      if (!linhas.includes(linha)) linhas.push(linha);
    } else {
      linhas = linhas.filter(l => l !== linha);
    }
    ta.value = linhas.join('\n');
  }

  /* ---------- Exportar / importar um exame ---------- */
  function exportarExame(prefixo) {
    const snap = window.patSnap();
    const nome = (snap.paciente || 'exame').trim().replace(/\s+/g, '_');
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = prefixo + '_' + nome + '_' + (snap.data || '').replace(/-/g, '') + '.json';
    a.click();
  }

  function importarExame(tipoEsperado) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = ev => {
        let snap;
        try { snap = JSON.parse(ev.target.result); } catch (x) { erro('Arquivo inválido.'); return; }
        if (Array.isArray(snap)) { mesclarBanco(snap); return; }
        if (snap.tipoExame && tipoEsperado && snap.tipoExame !== tipoEsperado &&
            !confirm('Este arquivo é de outro tipo de exame. Abrir mesmo assim?')) return;
        window.patRestore(snap);
        aviso('📥 Exame importado: ' + (snap.paciente || 'sem nome'));
      };
      r.readAsText(f);
    };
    inp.click();
  }

  /* ---------- Importar banco completo (backup "Exportar todos") ---------- */
  const BANCO_KEY = 'thyrodimona_banco_unificado_v1';

  /** Junta exames de um backup ao banco deste navegador, sem duplicar (mesmo id = fica o mais recente). */
  function mesclarBanco(lista) {
    const validos = lista.filter(x => x && typeof x === 'object' && x.id != null);
    if (!validos.length) { erro('Nenhum exame encontrado neste arquivo.'); return; }
    let local;
    try { local = JSON.parse(localStorage.getItem(BANCO_KEY) || '[]'); } catch (e) { local = []; }
    const porId = new Map(local.map(x => [String(x.id), x]));
    let novos = 0, atualizados = 0, iguais = 0;
    validos.forEach(x => {
      const k = String(x.id), atual = porId.get(k);
      if (!atual) { porId.set(k, x); novos++; }
      else if ((x.savedAt || '') > (atual.savedAt || '')) { porId.set(k, x); atualizados++; }
      else iguais++;
    });
    if (!confirm(`Backup com ${validos.length} exame(s):\n• ${novos} novo(s)\n• ${atualizados} mais recente(s) que os deste computador\n• ${iguais} já existente(s) (mantidos)\n\nImportar?`)) return;
    if (servidor === true) {
      chamar('POST', 'api/sincronizar', { exames: validos, origem: 'importacao' })
        .then(est => sincronizar().then(() => {
          const r = est.resultado || {};
          if (typeof window.renderBanco === 'function' && document.getElementById('banco-body')) window.renderBanco();
          aviso(`📥 Backup importado no servidor: ${r.novos || 0} novo(s), ${r.atualizados || 0} atualizado(s).`);
        }))
        .catch(() => erro('Sem conexão com o servidor agora. Tente importar de novo em instantes.'));
      return;
    }
    if (!gravarBanco(Array.from(porId.values()))) { erro('Não foi possível importar: o espaço do navegador está cheio.'); return; }
    if (typeof window.renderBanco === 'function' && document.getElementById('banco-body')) window.renderBanco();
    aviso(`📥 Banco importado: ${novos} novo(s), ${atualizados} atualizado(s). Total: ${porId.size} exame(s).`);
  }

  /** Backup de todo o banco (os três tipos de exame) num arquivo .json. */
  function exportarBanco() {
    const db = localStorage.getItem(BANCO_KEY) || '[]';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([db], { type: 'application/json' }));
    a.download = 'backup_thyrodimona_' + hoje().replace(/-/g, '') + '.json';
    a.click();
  }

  function importarBanco() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = ev => {
        let dados;
        try { dados = JSON.parse(ev.target.result); } catch (x) { erro('Arquivo inválido.'); return; }
        if (!Array.isArray(dados)) dados = [dados]; // aceita também um exame avulso
        mesclarBanco(dados);
      };
      r.readAsText(f);
    };
    inp.click();
  }

  /* =====================================================
     MODAL DE CONFIGURAÇÕES
  ===================================================== */
  let modal = null;
  let rascunho = null;   // config em edição
  let original = null;   // <img> com a foto enviada (para reprocessar o fundo)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }

  function montarModal() {
    modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'td-modal-config';
    modal.innerHTML = `
      <div class="modal td-modal">
        <button class="modal-close" data-acao="fechar">✕</button>
        <h2>⚙ Configurações do médico</h2>
        <p class="td-sub">Valem para os três laudos e ficam salvas neste navegador.</p>
        <div class="td-grid">
          <div><div class="lbl">Nome na assinatura</div><input type="text" data-campo="nome"></div>
          <div><div class="lbl">Especialidade</div><input type="text" data-campo="qual"></div>
          <div><div class="lbl">CRM / RQE</div><input type="text" data-campo="crm"></div>
          <div><div class="lbl">Médico executante (cabeçalho)</div><input type="text" data-campo="executante"></div>
        </div>

        <div class="sec">Assinatura e carimbo</div>
        <div style="margin-bottom:12px"><div class="lbl">Estilo</div>
          <select data-campo="estilo">
            <option value="fluxus">Carimbo digital em texto (como no FLUXUS)</option>
            <option value="imagem">Imagem (rubrica ou carimbo escaneado)</option>
          </select>
        </div>
        <div class="td-sig-wrap">
          <div>
           <div data-grupo="fluxus">
            <div class="td-grid" style="grid-template-columns:1fr">
              <div><div class="lbl">Nome no carimbo</div><input type="text" data-campo="carimboNome"></div>
              <div><div class="lbl">CRM / RQE no carimbo</div><input type="text" data-campo="carimboCrm"></div>
              <div><div class="lbl">Nome completo (abaixo da linha)</div><input type="text" data-campo="nomeCompleto"></div>
              <div><div class="lbl">Linha abaixo do nome</div><input type="text" data-campo="linhaInferior"></div>
            </div>
            <label style="display:flex;align-items:flex-start;gap:7px;font-size:13px;cursor:pointer;margin-bottom:6px">
              <input type="checkbox" data-campo="icp" style="width:16px;height:16px;accent-color:var(--accent);flex-shrink:0;margin-top:2px">
              <span>Mostrar "Assinado digitalmente (ICP-Brasil)". Ligue só se você for assinar o PDF com o certificado digital depois de gerar.</span>
            </label>
           </div>
           <div data-grupo="fluxus" style="margin-top:10px">
            <div class="lbl">Rubrica sobre o carimbo (opcional)</div>
            <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
              <button class="tbtn primary" data-acao="enviar">✍ Enviar rubrica</button>
              <button class="tbtn warn" data-acao="remover">Remover rubrica</button>
            </div>
            <div class="td-slider">
              <div class="lbl"><span>Tamanho da rubrica</span><span data-val="rubricaLargura"></span></div>
              <input type="range" min="12" max="60" step="1" data-campo="rubricaLargura">
            </div>
            <div class="td-slider">
              <div class="lbl"><span>Quanto desce sobre o carimbo</span><span data-val="rubricaSobre"></span></div>
              <input type="range" min="0" max="30" step="0.5" data-campo="rubricaSobre">
            </div>
            <div class="td-slider">
              <div class="lbl"><span>Deslocamento lateral</span><span data-val="horizontalFx"></span></div>
              <input type="range" min="-40" max="40" step="1" data-campo="horizontal" data-fx="1">
            </div>
           </div>
           <div data-grupo="imagem">
            <p class="td-sub">Assine e carimbe uma folha branca, fotografe ou escaneie bem de frente e envie a imagem aqui. O fundo branco é removido automaticamente.</p>
            <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
              <button class="tbtn primary" data-acao="enviar">📷 Enviar imagem</button>
              <button class="tbtn warn" data-acao="remover">Remover imagem</button>
              <input type="file" accept="image/*" data-campo="arquivo" style="display:none">
            </div>
            <div class="td-slider" data-grupo="fundo">
              <div class="lbl"><span>Remoção do fundo</span><span data-val="limiar"></span></div>
              <input type="range" min="150" max="250" step="1" value="215" data-campo="limiar">
            </div>
            <div class="td-slider">
              <div class="lbl"><span>Tamanho</span><span data-val="largura"></span></div>
              <input type="range" min="20" max="100" step="1" data-campo="largura">
            </div>
            <div class="td-slider">
              <div class="lbl"><span>Sobreposição na linha</span><span data-val="sobreposicao"></span></div>
              <input type="range" min="0" max="30" step="0.5" data-campo="sobreposicao">
            </div>
            <div class="td-slider">
              <div class="lbl"><span>Deslocamento lateral</span><span data-val="horizontal"></span></div>
              <input type="range" min="-50" max="50" step="1" data-campo="horizontal">
            </div>
           </div>
           <div>
            <label style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer;margin-top:8px">
              <input type="checkbox" data-campo="assinarPadrao" style="width:16px;height:16px;accent-color:var(--accent)">
              Marcar "Incluir assinatura e carimbo" em todo laudo novo
            </label>
            <label style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer;margin-top:6px">
              <input type="checkbox" data-campo="condutaPadrao" style="width:16px;height:16px;accent-color:var(--accent)">
              Incluir a conduta (ACR) na tabela TI-RADS de todo laudo novo
            </label>
            <label data-grupo="imagem" style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer;margin-top:6px">
              <input type="checkbox" data-campo="ocultarTexto" style="width:16px;height:16px;accent-color:var(--accent)">
              A imagem já tem carimbo: esconder linha, nome e CRM abaixo dela
            </label>
           </div>
          </div>
          <div>
            <div class="lbl">Prévia</div>
            <div class="td-sig-preview">
              <img class="td-pv-img" alt="">
              <div class="td-pv-line"></div>
              <div class="td-pv-nome"></div>
              <div class="td-pv-qual"></div>
              <div class="td-pv-vazio">Nenhuma imagem enviada</div>
              <div class="td-pv-fluxus"></div>
            </div>
          </div>
        </div>
        <div class="sec">Laudo</div>
        <div class="td-grid">
          <div><div class="lbl">Linfonodo: sugerir suspeito com eixo curto a partir de (mm)</div><input type="number" step="0.5" min="1" data-campo="linfoCurto"></div>
          <div><div class="lbl">… no nível II (jugulodigástrico) (mm)</div><input type="number" step="0.5" min="1" data-campo="linfoCurtoII"></div>
          <div class="full"><button class="tbtn" data-acao="frases">📝 Editar frases e textos do laudo (indicações, chips, achados, técnica…)</button></div>
        </div>
        <div class="td-legal"><b>Importante:</b> estas configurações ficam só neste navegador e não vão para o GitHub. Um PDF enviado por e-mail ou WhatsApp só tem validade legal com assinatura digital ICP-Brasil (certificado digital), aplicada depois de gerar o PDF, como no FLUXUS.</div>
        <div class="td-acoes">
          <button class="tbtn esq" data-acao="fechar">Cancelar</button>
          <button class="tbtn primary" data-acao="salvar">💾 Salvar configurações</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', e => {
      if (e.target === modal) return fecharConfig();
      const acao = e.target.closest('[data-acao]')?.dataset.acao;
      if (acao === 'fechar') fecharConfig();
      if (acao === 'salvar') salvarModal();
      if (acao === 'frases') { fecharConfig(); abrirFrases(); }
      if (acao === 'enviar') q('arquivo').click();
      if (acao === 'remover') { rascunho.img = ''; original = null; atualizarPrevia(); }
    });
    modal.addEventListener('input', e => {
      const campo = e.target.dataset.campo;
      if (!campo || campo === 'arquivo') return;
      if (e.target.type === 'range') {
        if (campo === 'limiar') { if (original) rascunho.img = processarImagem(original, +e.target.value); }
        else rascunho[campo] = +e.target.value;
      } else if (e.target.type === 'checkbox') {
        rascunho[campo] = e.target.checked;
      } else {
        rascunho[campo] = e.target.value;
      }
      atualizarPrevia();
    });
    q('arquivo').addEventListener('change', e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      const leitor = new FileReader();
      leitor.onload = ev => {
        const img = new Image();
        img.onload = () => { original = img; rascunho.img = processarImagem(img, +q('limiar').value); atualizarPrevia(); };
        img.onerror = () => erro('Não consegui abrir esta imagem. Tente JPG ou PNG.');
        img.src = ev.target.result;
      };
      leitor.readAsDataURL(f);
    });
  }

  function q(campo) { return modal.querySelector(`[data-campo="${campo}"]:not([data-fx])`); }

  /** Remove o fundo claro, recorta as bordas vazias e devolve um PNG transparente. */
  function processarImagem(img, limiar) {
    const MAX = 1200;
    const escala = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * escala));
    const h = Math.max(1, Math.round(img.naturalHeight * escala));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const dados = ctx.getImageData(0, 0, w, h);
    const p = dados.data;
    const SUAVE = 40;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const lum = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        let a = p[i + 3];
        if (lum >= limiar) a = 0;
        else if (lum > limiar - SUAVE) a = Math.round(a * (limiar - lum) / SUAVE);
        p[i + 3] = a;
        if (a > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    ctx.putImageData(dados, 0, 0);
    if (x1 < 0) return cv.toDataURL('image/png'); // nada restou: devolve como está
    const m = 6;
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function atualizarPrevia() {
    const r = rascunho;
    ['nome', 'qual', 'crm', 'executante', 'carimboNome', 'carimboCrm', 'nomeCompleto', 'linhaInferior', 'linfoCurto', 'linfoCurtoII'].forEach(k => { if (document.activeElement !== q(k)) q(k).value = r[k] || ''; });
    q('estilo').value = r.estilo; q('icp').checked = !!r.icp; q('condutaPadrao').checked = r.condutaPadrao !== false;
    const fx = r.estilo === 'fluxus';
    modal.querySelectorAll('[data-grupo="fluxus"]').forEach(el => { el.style.display = fx ? '' : 'none'; });
    modal.querySelectorAll('[data-grupo="imagem"]').forEach(el => { el.style.display = fx ? 'none' : ''; });
    const pvFx = modal.querySelector('.td-pv-fluxus');
    pvFx.style.display = fx ? 'block' : 'none';
    pvFx.innerHTML = fx ? blocoFluxus(r, r.img) : '';
    if (fx) {
      q('rubricaLargura').value = r.rubricaLargura; q('rubricaSobre').value = r.rubricaSobre;
      modal.querySelector('[data-campo="horizontal"][data-fx]').value = r.horizontal;
      modal.querySelector('[data-val="rubricaLargura"]').textContent = r.rubricaLargura + ' mm';
      modal.querySelector('[data-val="rubricaSobre"]').textContent = r.rubricaSobre + ' mm';
      modal.querySelector('[data-val="horizontalFx"]').textContent = (r.horizontal > 0 ? '+' : '') + r.horizontal + ' mm';
    }
    modal.querySelectorAll('.td-pv-img,.td-pv-line,.td-pv-nome,.td-pv-qual,.td-pv-vazio').forEach(el => { if (fx) el.style.display = 'none'; });
    if (fx) return;
    q('largura').value = r.largura; q('sobreposicao').value = r.sobreposicao; q('horizontal').value = r.horizontal;
    q('assinarPadrao').checked = !!r.assinarPadrao;
    q('ocultarTexto').checked = !!r.ocultarTexto;
    modal.querySelectorAll('.td-pv-line,.td-pv-nome,.td-pv-qual').forEach(el => { el.style.display = (r.ocultarTexto && r.img) ? 'none' : ''; });
    modal.querySelector('[data-val="largura"]').textContent = r.largura + ' mm';
    modal.querySelector('[data-val="sobreposicao"]').textContent = r.sobreposicao + ' mm';
    modal.querySelector('[data-val="horizontal"]').textContent = (r.horizontal > 0 ? '+' : '') + r.horizontal + ' mm';
    modal.querySelector('[data-val="limiar"]').textContent = original ? q('limiar').value : 'envie uma imagem';
    q('limiar').disabled = !original;
    const pv = modal.querySelector('.td-pv-img');
    pv.style.display = r.img ? 'block' : 'none';
    if (r.img) {
      pv.src = r.img;
      pv.style.width = r.largura + 'mm';
      pv.style.left = r.horizontal + 'mm';
      pv.style.marginBottom = r.ocultarTexto ? '0' : '-' + r.sobreposicao + 'mm';
    }
    modal.querySelector('.td-pv-vazio').style.display = r.img ? 'none' : 'flex';
    modal.querySelector('.td-pv-nome').textContent = r.nome || '';
    modal.querySelector('.td-pv-qual').textContent = [r.qual, r.crm].filter(Boolean).join(' · ');
  }

  function abrirConfig() {
    if (!modal) montarModal();
    rascunho = Object.assign({}, config());
    original = null;
    atualizarPrevia();
    modal.classList.add('open');
  }

  function fecharConfig() { if (modal) modal.classList.remove('open'); }

  function salvarModal() {
    try {
      salvarConfig(rascunho);
    } catch (e) {
      erro('Não foi possível salvar: o espaço do navegador está cheio. Tente uma imagem menor.');
      return;
    }
    fecharConfig();
    iniciarPagina();
    if (typeof window.render === 'function') window.render();
    aviso('✅ Configurações salvas.');
  }


  /* ---------- Banco de exames no servidor (Fase 2) ----------
     O servidor é a fonte da verdade. O navegador guarda uma cópia (BANCO_KEY) para as telas e uma fila do que
     ainda não chegou ao servidor (sem internet, servidor fora): nada se perde e tudo é reenviado sozinho.
     Sem servidor (GitHub Pages, arquivo aberto no computador) o sistema funciona como antes, só no navegador. */
  const PEND_KEY = 'thyrodimona_pendentes_v1';
  const SINC_KEY = 'thyrodimona_sinc_v1';
  let servidor = null;       // null: ainda não sei · true: banco no servidor · false: só no navegador
  let sincronizando = null;

  function lerJSON(k, padrao) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? padrao : v; } catch (e) { return padrao; } }
  function lerBanco() { const v = lerJSON(BANCO_KEY, []); return Array.isArray(v) ? v : []; }
  function gravarBanco(db) {
    try { localStorage.setItem(BANCO_KEY, JSON.stringify(db)); return true; }
    catch (e) { console.warn('cópia local cheia', e); return false; }
  }
  function lerPend() { const p = lerJSON(PEND_KEY, {}); return { salvar: Array.isArray(p.salvar) ? p.salvar.map(String) : [], excluir: Array.isArray(p.excluir) ? p.excluir : [] }; }
  function gravarPend(p) { localStorage.setItem(PEND_KEY, JSON.stringify(p)); atualizarIndicador(); }
  function nPend() { const p = lerPend(); return p.salvar.length + p.excluir.length; }

  async function chamar(metodo, url, corpo) {
    let r;
    try {
      r = await fetch(url, { method: metodo, credentials: 'same-origin', cache: 'no-store',
        headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
    } catch (e) { throw new Error('sem-conexao'); }
    const tipo = r.headers.get('content-type') || '';
    if (!tipo.includes('application/json')) {
      if (r.status === 401) throw new Error('login');
      if ([429, 502, 503, 504].includes(r.status)) throw new Error('sem-conexao'); // servidor fora do ar por um momento
      servidor = false; throw new Error('sem-servidor');
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    servidor = true;
    return r.json();
  }

  /** Envia a fila (e, na primeira vez neste navegador, tudo o que ele tem) e traz o banco atualizado. */
  function sincronizar() {
    if (servidor === false) return Promise.resolve(null);
    if (sincronizando) return sincronizando;
    sincronizando = (async () => {
      const pend = lerPend();
      const primeira = !localStorage.getItem(SINC_KEY);
      const db = lerBanco();
      const idsPend = new Set(pend.salvar);
      const enviar = primeira ? db : db.filter(e => idsPend.has(String(e.id)));
      const exclEnviadas = pend.excluir.slice();
      const est = await chamar('POST', 'api/sincronizar', { exames: enviar, excluir: exclEnviadas, origem: primeira ? 'importacao' : 'salvar' });
      // o que foi salvo ou excluído enquanto a sincronização corria continua na fila
      const versaoEnviada = new Map(enviar.map(e => [String(e.id), e.savedAt]));
      const local = new Map(lerBanco().map(e => [String(e.id), e]));
      const agora = lerPend();
      const restoSalvar = agora.salvar.filter(id => { const e = local.get(id); return !(e && versaoEnviada.has(id) && versaoEnviada.get(id) === e.savedAt); });
      const restoExcluir = agora.excluir.filter(x => !exclEnviadas.some(y => String(y.id) === String(x.id) && y.em === x.em));
      const porId = new Map(est.exames.map(e => [String(e.id), e]));
      restoSalvar.forEach(id => { const e = local.get(id); if (e) porId.set(id, e); });
      restoExcluir.forEach(x => porId.delete(String(x.id)));
      gravarBanco(Array.from(porId.values()));
      gravarPend({ salvar: restoSalvar, excluir: restoExcluir });
      localStorage.setItem(SINC_KEY, est.agora);
      const r = est.resultado || {};
      if (primeira && (r.novos || r.atualizados)) aviso(`☁ ${r.novos + r.atualizados} exame(s) deste computador enviado(s) para o servidor.`);
      atualizarSugestoes();
      atualizarComparacao();
      return est;
    })().catch(e => { ultimoErro = e.message; return null; })
      .finally(() => { sincronizando = null; atualizarIndicador(); });
    return sincronizando;
  }
  let ultimoErro = '';

  /** Salva um exame (chamado pelo botão Salvar das telas). */
  async function salvarExame(snap) {
    marcarLimpo();
    const db = lerBanco();
    const i = db.findIndex(p => String(p.id) === String(snap.id));
    if (i >= 0) db[i] = snap; else db.push(snap);
    const coube = gravarBanco(db);
    if (servidor === false) {
      if (!coube) erro('Não foi possível salvar: o espaço deste navegador está cheio. Exporte um backup pelo Banco.');
      else aviso('✅ Exame salvo neste navegador: ' + snap.paciente);
      return;
    }
    const id = String(snap.id);
    const pend = lerPend(); if (!pend.salvar.includes(id)) pend.salvar.push(id); gravarPend(pend);
    try {
      const r = await chamar('PUT', 'api/exames/' + encodeURIComponent(id), snap);
      const p2 = lerPend(); const atual = lerBanco().find(e => String(e.id) === id);
      if (!atual || atual.savedAt === snap.savedAt) { p2.salvar = p2.salvar.filter(x => x !== id); gravarPend(p2); }
      if (r.resultado === 'ignorado') {
        const db2 = lerBanco().filter(e => String(e.id) !== id);
        if (r.exame) db2.push(r.exame);
        gravarBanco(db2);
        erro(r.excluido
          ? 'Este exame foi para a Lixeira em outro computador depois desta edição, então não foi salvo. Para recuperá-lo: Banco → Lixeira → Restaurar.'
          : 'Este exame foi alterado em outro computador depois que você o abriu, e a versão de lá foi mantida. A sua cópia ficou guardada no histórico do servidor. Abra o exame de novo pelo Banco para ver a versão atual.');
        return;
      }
      aviso('✅ Exame salvo no servidor: ' + snap.paciente);
    } catch (e) {
      if (e.message === 'sem-servidor') aviso('✅ Exame salvo neste navegador: ' + snap.paciente);
      else if (e.message === 'login') aviso('⚠ Salvo neste computador. O login expirou: recarregue a página (F5) e entre de novo; o exame é enviado em seguida.');
      else aviso('⚠ Salvo neste computador. Sem conexão com o servidor agora: o exame é enviado sozinho quando a conexão voltar.');
    }
  }

  /** Exclui um exame: vai para a Lixeira do servidor (dá para restaurar). */
  async function excluirExame(id) {
    id = String(id);
    gravarBanco(lerBanco().filter(p => String(p.id) !== id));
    if (servidor === false) { aviso('🗑 Exame excluído.'); return; }
    const em = new Date().toISOString();
    const pend = lerPend();
    pend.salvar = pend.salvar.filter(x => x !== id);
    pend.excluir.push({ id, em });
    gravarPend(pend);
    try {
      await chamar('DELETE', 'api/exames/' + encodeURIComponent(id) + '?em=' + encodeURIComponent(em));
      const p2 = lerPend(); p2.excluir = p2.excluir.filter(x => !(String(x.id) === id && x.em === em)); gravarPend(p2);
      aviso('🗑 Exame movido para a Lixeira (Banco → Lixeira para recuperar).');
    } catch (e) {
      aviso('🗑 Excluído neste computador. O servidor é avisado quando a conexão voltar.');
    }
  }

  /* Lixeira */
  let modalLixeira = null;
  async function abrirLixeira() {
    if (servidor !== true) { erro('A Lixeira existe só no site com login (laudos.dradimonamacedo.com.br).'); return; }
    if (!modalLixeira) {
      modalLixeira = document.createElement('div');
      modalLixeira.className = 'modal-overlay'; modalLixeira.id = 'td-modal-lixeira';
      modalLixeira.innerHTML = `<div class="modal td-modal" style="max-width:720px">
        <button class="modal-close" data-acao="fechar">✕</button>
        <h2>🗑 Lixeira</h2>
        <p class="td-sub">Exames excluídos. Nada é apagado de vez: restaure o que foi excluído por engano.</p>
        <div class="td-lixeira-lista"></div></div>`;
      document.body.appendChild(modalLixeira);
      modalLixeira.addEventListener('click', async e => {
        if (e.target === modalLixeira || e.target.closest('[data-acao=fechar]')) return modalLixeira.classList.remove('open');
        const b = e.target.closest('[data-restaurar]'); if (!b) return;
        b.disabled = true; b.textContent = 'Restaurando…';
        try {
          await chamar('POST', 'api/exames/' + encodeURIComponent(b.dataset.restaurar) + '/restaurar');
          await sincronizar();
          aviso('↩ Exame restaurado. Ele voltou para o Banco.');
          desenharLixeira();
          if (typeof window.renderBanco === 'function' && document.getElementById('banco-body')) window.renderBanco();
        } catch (err) { b.disabled = false; b.textContent = '↩ Restaurar'; erro('Não foi possível restaurar agora. Tente de novo.'); }
      });
    }
    modalLixeira.classList.add('open');
    desenharLixeira();
  }
  const ROTULO_TIPO = { tireoide_doppler: 'USG Tireoide com Doppler', tireoide_sem_doppler: 'USG Tireoide sem Doppler', cervical: 'USG Cervical' };
  async function desenharLixeira() {
    const lista = modalLixeira.querySelector('.td-lixeira-lista');
    lista.innerHTML = '<p class="td-sub">Carregando…</p>';
    try {
      const { itens } = await chamar('GET', 'api/lixeira');
      lista.innerHTML = itens.length ? itens.map(x => `<div class="banco-exame-row">
          <span class="banco-group-name" style="flex:1">${esc(x.paciente || 'Sem nome')}</span>
          <span class="banco-exame-tipo">${esc(ROTULO_TIPO[x.tipo] || x.tipo || '')}</span>
          <span class="banco-exame-data">${x.data ? esc(x.data.split('-').reverse().join('/')) : '—'}</span>
          <span class="td-sub" style="margin:0">excluído em ${esc(new Date(x.excluido_em).toLocaleDateString('pt-BR'))}</span>
          <button class="banco-exame-btn" data-restaurar="${esc(x.id)}">↩ Restaurar</button></div>`).join('')
        : '<p class="td-sub">A Lixeira está vazia.</p>';
    } catch (e) { lista.innerHTML = '<p class="td-sub">Sem conexão com o servidor agora.</p>'; }
  }

  /* Trazer os exames que estavam no Google Drive (sistema antigo), uma vez */
  const GD_CLIENTE = '860227220685-ivq0viggbmotcots81f7ke1f3tvi73co.apps.googleusercontent.com';
  const GD_ARQUIVO = 'thyrodimona_banco.json';
  function carregarGoogle() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client';
      s.onload = ok; s.onerror = () => falha(new Error('google')); document.head.appendChild(s);
    });
  }
  function trazerDoDrive() {
    if (servidor !== true) { erro('Disponível só no site com login (laudos.dradimonamacedo.com.br).'); return; }
    if (!(window.google && google.accounts && google.accounts.oauth2)) {
      carregarGoogle().then(() => aviso('Pronto. Clique em "Trazer do Google Drive" de novo.')).catch(() => erro('Não consegui falar com o Google. Verifique a internet.'));
      return;
    }
    const cliente = google.accounts.oauth2.initTokenClient({
      client_id: GD_CLIENTE, scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: async resp => {
        if (resp.error) { erro('O Google não autorizou: ' + resp.error); return; }
        const cab = { Authorization: 'Bearer ' + resp.access_token };
        try {
          aviso('☁ Lendo os exames do Google Drive…');
          const l = await (await fetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=' + encodeURIComponent(`name="${GD_ARQUIVO}"`), { headers: cab })).json();
          const f = l.files && l.files[0];
          if (!f) { erro('Não há exames guardados no Google Drive desta conta.'); return; }
          const lista = await (await fetch('https://www.googleapis.com/drive/v3/files/' + f.id + '?alt=media', { headers: cab })).json();
          if (!Array.isArray(lista)) { erro('O arquivo do Google Drive não tem o formato esperado.'); return; }
          const est = await chamar('POST', 'api/sincronizar', { exames: lista, origem: 'importacao' });
          const r = est.resultado || {};
          localStorage.setItem('thyrodimona_drive_trazido', new Date().toISOString());
          await sincronizar();
          if (typeof window.renderBanco === 'function' && document.getElementById('banco-body')) window.renderBanco();
          aviso(`Google Drive: ${lista.length} exame(s) lidos.\n• ${r.novos || 0} novo(s) no servidor\n• ${r.atualizados || 0} atualizado(s) (versão do Drive era mais nova)\n• ${lista.length - (r.novos || 0) - (r.atualizados || 0)} já estavam no servidor\n\nO arquivo no Drive não foi apagado.`);
        } catch (e) { erro('Não foi possível trazer do Google Drive agora: ' + e.message); }
      }
    });
    cliente.requestAccessToken({ prompt: '' });
  }

  /* Indicador na barra (no lugar do antigo "Conectar Drive") */
  function atualizarIndicador() {
    const b = document.getElementById('btn-drive-connect'); if (!b) return;
    const carga = document.getElementById('btn-drive-load'); if (carga) carga.style.display = 'none';
    b.removeAttribute('onclick');
    b.onclick = () => sincronizar().then(r => aviso(r ? '☁ Banco atualizado com o servidor.' : (servidor === false ? 'Sem servidor: os exames ficam só neste navegador.' : '⚠ Sem conexão com o servidor agora.')));
    const n = nPend();
    if (servidor === false) { b.textContent = '💾 Neste navegador'; b.title = 'Aberto fora do site com login: os exames ficam só neste navegador.'; b.style.color = ''; b.style.borderColor = ''; return; }
    if (servidor === null) { b.textContent = '☁ Conectando…'; b.title = ''; return; }
    if (n || (ultimoErro && ultimoErro !== 'sem-servidor' && !sincronizando)) {
      b.textContent = n ? `⚠ ${n} a enviar` : '⚠ Sem conexão';
      b.title = 'Há exames salvos só neste computador. Clique para tentar enviar agora (também tenta sozinho a cada minuto).';
      b.style.color = 'var(--warn, #e3a33b)'; b.style.borderColor = 'var(--warn, #e3a33b)';
    } else {
      b.textContent = '☁ Servidor ✓'; b.title = 'Exames guardados no servidor. Clique para atualizar a lista agora.';
      b.style.color = 'var(--accent)'; b.style.borderColor = 'var(--accent)';
    }
  }

  /* Sugestão de pacientes já atendidos ao digitar o nome */
  function chaveNome(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function atualizarSugestoes() {
    const campo = document.getElementById('paciente'); if (!campo) return;
    let dl = document.getElementById('td-pacientes');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'td-pacientes'; document.body.appendChild(dl); campo.setAttribute('list', 'td-pacientes'); campo.setAttribute('autocomplete', 'off'); }
    const vistos = new Map();
    lerBanco().slice().sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || ''))).forEach(e => { const k = chaveNome(e.paciente); if (k && !vistos.has(k)) vistos.set(k, e.paciente.trim()); });
    dl.innerHTML = Array.from(vistos.values()).map(n => `<option value="${esc(n)}">`).join('');
    if (!campo._tdOuvindo) {
      campo._tdOuvindo = true;
      campo.addEventListener('change', () => {
        if (document._currentPatId) return; // editando um exame salvo
        const k = chaveNome(campo.value); if (!k) return;
        const n = lerBanco().filter(e => chaveNome(e.paciente) === k).length;
        if (n) aviso(`📂 ${campo.value.trim()} já tem ${n} exame(s) no Banco. Para um controle, abra o último e use "Novo a partir deste".`);
      });
    }
  }

  function iniciarBanco() {
    atualizarIndicador();
    atualizarSugestoes();
    sincronizar().then(() => {
      if (servidor === true && !localStorage.getItem('thyrodimona_drive_trazido')) carregarGoogle().catch(() => {});
      if (typeof window.renderBanco === 'function' && document.getElementById('modal-banco')?.classList.contains('open')) window.renderBanco();
    });
    setInterval(() => { if (servidor === true && (nPend() || ultimoErro)) sincronizar(); }, 60 * 1000);
    window.addEventListener('online', () => sincronizar());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar().then(() => { if (typeof window.renderBanco === 'function' && document.getElementById('modal-banco')?.classList.contains('open')) window.renderBanco(); }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarBanco); else iniciarBanco();

  /* ---------- Fase 3: TI-RADS (ACR 2017), conduta e comparação com o exame anterior ---------- */
  // Focos ecogênicos somam entre tipos diferentes (ACR); "Nenhum" é exclusivo.
  const FOCOS = [['Nenhum/cauda cometa', 0], ['Macrocalcificações', 1], ['Calcificação periférica', 2], ['Puntiformes', 3]];
  const SEGUIMENTO = { // [PAAF a partir de (mm), seguimento a partir de (mm), seguimento]
    TR3: [25, 15, 'US em 1, 3 e 5 anos'],
    TR4: [15, 10, 'US em 1, 2, 3 e 5 anos'],
    TR5: [10, 5, 'US anual por até 5 anos']
  };
  function medidasMM(n) {
    return ['eixo_c', 'eixo_l', 'eixo_e'].map(k => {
      const mm = parseFloat(n[k + '_mm']);
      return mm > 0 ? mm : (parseFloat(n[k]) || 0) * 10;
    });
  }
  function focosSel(n) {
    if (Array.isArray(n.focos_sel)) return n.focos_sel;
    return n.focos_label ? [n.focos_label] : [];
  }
  function alternarFoco(n, rotulo) {
    let sel = focosSel(n).slice();
    if (rotulo === FOCOS[0][0]) sel = sel.includes(rotulo) ? [] : [rotulo];
    else {
      sel = sel.filter(x => x !== FOCOS[0][0]);
      sel = sel.includes(rotulo) ? sel.filter(x => x !== rotulo) : sel.concat(rotulo);
    }
    sel = FOCOS.map(f => f[0]).filter(r => sel.includes(r)); // ordem fixa
    n.focos_sel = sel;
    n.focos_pts = sel.reduce((s, r) => s + (FOCOS.find(f => f[0] === r) || [0, 0])[1], 0);
    n.focos_label = sel.join(', ');
  }
  function fmtMM(mm) { return (mm / 10).toFixed(1).replace('.', ',') + ' cm'; }
  function tiradsConduta(cat, maiorMM) {
    if (cat === 'TR1' || cat === 'TR2') return { curta: 'Sem PAAF', longa: 'Sem indicação de PAAF ou de seguimento.' };
    const s = SEGUIMENTO[cat];
    if (!s) return { curta: '—', longa: '' };
    if (!maiorMM) return { curta: '—', longa: 'Informe as medidas para definir a conduta.' };
    if (maiorMM >= s[0]) return { curta: 'PAAF indicada', longa: `PAAF recomendada (${cat} ≥ ${fmtMM(s[0])}).` };
    if (maiorMM >= s[1]) return { curta: s[2], longa: `Seguimento ultrassonográfico: ${s[2].replace(/^US /, '')} (${cat} ≥ ${fmtMM(s[1])}).` };
    return { curta: 'Sem PAAF', longa: `Sem indicação de PAAF ou de seguimento (${cat} < ${fmtMM(s[1])}).` };
  }
  /** Pontos, categoria e conduta ACR de um nódulo. Espongiforme: 0 ponto, sem somar as demais características. */
  function tirads(n) {
    const espongiforme = n.comp_label === 'Espongiforme';
    const total = espongiforme ? 0
      : (n.comp_pts || 0) + (n.ecog_pts || 0) + (n.forma_pts || 0) + (n.margens_pts || 0) + (n.focos_pts || 0);
    const cat = total === 0 ? 'TR1' : total <= 2 ? 'TR2' : total === 3 ? 'TR3' : total <= 6 ? 'TR4' : 'TR5';
    const maior = Math.max(...medidasMM(n));
    const c = tiradsConduta(cat, maior);
    return { total, cat, conduta: c.longa, curta: c.curta, espongiforme };
  }

  /* Crescimento pelo critério ACR: ≥ 20% (e ≥ 2 mm) em pelo menos 2 dimensões, ou ≥ 50% no volume */
  function crescimento(ant, atu) {
    if (ant.some(v => !v) || atu.some(v => !v)) return null;
    const dims = atu.filter((v, i) => v - ant[i] >= 2 && v >= ant[i] * 1.2).length;
    const vA = ant[0] * ant[1] * ant[2], vB = atu[0] * atu[1] * atu[2];
    const dv = (vB - vA) / vA;
    const status = (dims >= 2 || dv >= 0.5) ? 'crescimento' : dv <= -0.5 ? 'reducao' : 'estavel';
    return { status, dv };
  }
  const STATUS = {
    crescimento: ['Crescimento significativo', 'crescimento significativo (critério ACR)'],
    reducao: ['Redução', 'redução volumétrica'],
    estavel: ['Estável', 'sem crescimento significativo (critério ACR)']
  };

  function volLobo(c, l, e) {
    const cm = v => { v = parseFloat(v); return v ? parseFloat((v / 10).toFixed(1)) : 0; };
    c = cm(c); l = cm(l); e = cm(e);
    return (c && l && e) ? parseFloat((c * l * e * 0.523).toFixed(1)) : null;
  }
  function volumes(s) {
    const ld = volLobo(s.ld_comp, s.ld_larg, s.ld_esp), le = volLobo(s.le_comp, s.le_larg, s.le_esp);
    return { ld, le, total: (ld !== null && le !== null) ? parseFloat((ld + le).toFixed(1)) : null };
  }
  function dataBR(d) { return d ? String(d).split('-').reverse().join('/') : '—'; }
  function locNod(n) {
    if (n.lobo === 'Istmo') return 'istmo';
    return `${(n.polo || '').toLowerCase()} do lobo ${n.lobo === 'D' ? 'direito' : 'esquerdo'}`.trim();
  }
  function medidasTxt(mm) { return mm.every(v => v) ? mm.map(v => (v / 10).toFixed(1)).join(' × ') + ' cm' : 'sem medidas'; }

  const comp = { api: null, exameId: '', mapa: {}, noLaudo: true, notaConcl: true, ultimoHTML: '' };
  function examesDoPaciente(nome, idAtual) {
    const k = chaveNome(nome);
    if (!k) return [];
    return lerBanco().filter(e => !e.excluido_em && String(e.id) !== String(idAtual || '')
      && chaveNome(e.paciente) === k && /^tireoide/.test(e.tipoExame || 'tireoide_doppler'))
      .sort((a, b) => (b.data || '').localeCompare(a.data || '') || String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
  }
  /** Calcula a comparação a partir do exame atual (snap) e do anterior escolhido. */
  function calcularComparacao() {
    if (!comp.api) return null;
    const snap = comp.api.snap();
    const lista = examesDoPaciente(snap.paciente, snap.id);
    let ant = null;
    if (comp.exameId === 'nenhum') ant = null;
    else if (comp.exameId) ant = lista.find(e => String(e.id) === String(comp.exameId)) || null;
    if (!ant && comp.exameId !== 'nenhum') ant = lista.find(e => !snap.data || !e.data || e.data < snap.data) || null;
    if (!ant) return { snap, lista, ant: null };
    const antNods = (ant.nodulosState || []).map((n, i) => ({ n, i, mm: medidasMM(n) }));
    const usados = new Set();
    const pares = (snap.nodulosState || []).map((n, i) => {
      let escolha = comp.mapa[n.id];
      let a = null;
      if (escolha === 'novo') a = null;
      else if (escolha !== undefined && escolha !== '') a = antNods.find(x => String(x.i) === String(escolha) && !usados.has(x.i)) || null;
      else { // sugestão: mesmo lobo, de preferência o mesmo terço
        const livres = antNods.filter(x => !usados.has(x.i) && x.n.lobo === n.lobo);
        a = livres.find(x => x.n.polo === n.polo) || livres[0] || null;
        escolha = '';
      }
      if (a) usados.add(a.i);
      const mm = medidasMM(n);
      return { n, i, mm, a, auto: escolha === '', cresc: a ? crescimento(a.mm, mm) : null };
    });
    const soAnteriores = antNods.filter(x => !usados.has(x.i));
    return { snap, lista, ant, pares, soAnteriores, volAnt: volumes(ant), volAtu: volumes(snap) };
  }
  function variacao(a, b) {
    if (a == null || b == null) return '—';
    if (!a) return '—';
    const p = Math.round((b - a) / a * 100);
    return (p > 0 ? '+' : '') + p + '%';
  }
  function painelComparacaoHTML(r) {
    if (!r) return '';
    if (!chaveNome(r.snap.paciente)) return '<div class="td-comp-vazio">Preencha o nome do paciente para comparar com exames anteriores.</div>';
    if (!r.lista.length) return '<div class="td-comp-vazio">Nenhum exame anterior de tireoide salvo para este paciente.</div>';
    const tipoTxt = t => t === 'tireoide_sem_doppler' ? 'sem Doppler' : 'com Doppler';
    let h = `<div class="lbl">Exame anterior</div>
      <select data-comp="exame">
        <option value="nenhum" ${!r.ant ? 'selected' : ''}>Não comparar</option>
        ${r.lista.map(e => `<option value="${esc(e.id)}" ${r.ant && String(r.ant.id) === String(e.id) ? 'selected' : ''}>${dataBR(e.data)} · tireoide ${tipoTxt(e.tipoExame)}${(e.nodulosState || []).length ? ' · ' + e.nodulosState.length + ' nódulo(s)' : ''}</option>`).join('')}
      </select>`;
    if (!r.ant) return h;
    const v = r.volAnt, w = r.volAtu, ml = x => x == null ? '—' : String(x) + ' ml';
    h += `<table class="td-comp-tab"><thead><tr><th>Volume</th><th>${dataBR(r.ant.data)}</th><th>Atual</th><th>Variação</th></tr></thead><tbody>
      <tr><td>Lobo direito</td><td>${ml(v.ld)}</td><td>${ml(w.ld)}</td><td>${variacao(v.ld, w.ld)}</td></tr>
      <tr><td>Lobo esquerdo</td><td>${ml(v.le)}</td><td>${ml(w.le)}</td><td>${variacao(v.le, w.le)}</td></tr>
      <tr><td><b>Total</b></td><td>${ml(v.total)}</td><td>${ml(w.total)}</td><td>${variacao(v.total, w.total)}</td></tr>
    </tbody></table>`;
    const antNods = r.ant.nodulosState || [];
    h += r.pares.map(p => {
      const ops = `<option value="novo" ${!p.a ? 'selected' : ''}>Nódulo novo</option>` + antNods.map((a, j) =>
        `<option value="${j}" ${p.a && p.a.i === j ? 'selected' : ''}>Anterior N${j + 1}: ${esc(locNod(a))}, ${medidasTxt(medidasMM(a))}</option>`).join('');
      const st = p.cresc ? `<span class="td-comp-st td-st-${p.cresc.status}">${STATUS[p.cresc.status][0]} (vol. ${variacao(1, 1 + p.cresc.dv)})</span>`
        : p.a ? '<span class="td-comp-st">Faltam medidas</span>' : '<span class="td-comp-st td-st-novo">Novo</span>';
      return `<div class="td-comp-nod">
        <div><b>N${p.i + 1}</b> · ${esc(locNod(p.n))} · ${medidasTxt(p.mm)} ${st}</div>
        <select data-comp-nod="${esc(p.n.id)}">${ops}</select>
        ${p.auto && p.a ? '<div class="td-comp-dica">Pareamento sugerido pelo lobo e terço: confira.</div>' : ''}
      </div>`;
    }).join('');
    if (r.soAnteriores.length) h += `<div class="td-comp-dica">Sem par no exame atual: ${r.soAnteriores.map(x => `N${x.i + 1} anterior (${esc(locNod(x.n))}, ${medidasTxt(x.mm)})`).join('; ')}. Sai no laudo como "não identificado no presente exame".</div>`;
    h += `<label class="td-comp-chk"><input type="checkbox" data-comp="laudo" ${comp.noLaudo ? 'checked' : ''}> Incluir a comparação no laudo</label>`;
    h += `<label class="td-comp-chk"><input type="checkbox" data-comp="concl" ${comp.notaConcl ? 'checked' : ''}> Nota na conclusão</label>`;
    const nota = notaComparacao(r);
    if (comp.notaConcl && nota) h += `<div class="td-comp-dica">Na conclusão: “${esc(nota)}”</div>`;
    return h;
  }
  function atualizarComparacao() {
    const box = document.getElementById('comparacao-box');
    if (!box || !comp.api) return;
    const html = painelComparacaoHTML(calcularComparacao());
    if (html !== comp.ultimoHTML) { box.innerHTML = html; comp.ultimoHTML = html; }
  }
  function configurarComparacao(api) {
    comp.api = api;
    const box = document.getElementById('comparacao-box');
    if (box) box.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.comp === 'exame') { comp.exameId = t.value; comp.mapa = {}; }
      else if (t.dataset.comp === 'laudo') comp.noLaudo = t.checked;
      else if (t.dataset.comp === 'concl') comp.notaConcl = t.checked;
      else if (t.dataset.compNod !== undefined) comp.mapa[t.dataset.compNod] = t.value;
      else return;
      api.aoMudar();
    });
  }
  function estadoComparacao() {
    // guarda o exame e o pareamento efetivos, para o laudo reabrir igual
    const r = calcularComparacao();
    const mapa = {};
    if (r && r.ant) r.pares.forEach(p => { mapa[p.n.id] = p.a ? String(p.a.i) : 'novo'; });
    return { exameId: r && r.ant ? String(r.ant.id) : (comp.exameId === 'nenhum' ? 'nenhum' : ''), mapa, noLaudo: comp.noLaudo, notaConcl: comp.notaConcl };
  }
  function restaurarComparacao(e) {
    comp.exameId = (e && e.exameId) || ''; comp.mapa = (e && e.mapa) || {}; comp.noLaudo = e ? e.noLaudo !== false : true;
    // exame salvo antes da nota existir: não acrescenta nada à conclusão já impressa
    comp.notaConcl = e ? e.notaConcl === true : true;
    comp.ultimoHTML = '';
  }
  /** Bloco do laudo impresso (vazio se não houver comparação ou se estiver desmarcada). */
  function laudoComparacaoHTML() {
    if (!comp.noLaudo) return '';
    const r = calcularComparacao();
    if (!r || !r.ant) return '';
    const linhas = [];
    const v = r.volAnt, w = r.volAtu, ml = x => String(x) + ' ml';
    if (v.total != null && w.total != null) linhas.push(`Volume tireoidiano total: ${ml(v.total)} no exame anterior; ${ml(w.total)} no atual (${variacao(v.total, w.total)}).`);
    r.pares.forEach(p => {
      if (!p.a) linhas.push(`N${p.i + 1}: nódulo novo em relação ao exame anterior.`);
      else if (!p.cresc) linhas.push(`N${p.i + 1}: corresponde ao nódulo N${p.a.i + 1} do exame anterior (${medidasTxt(p.a.mm)}).`);
      else linhas.push(`N${p.i + 1}: previamente ${medidasTxt(p.a.mm)}; atualmente ${medidasTxt(p.mm)} — ${STATUS[p.cresc.status][1]}.`);
    });
    r.soAnteriores.forEach(x => linhas.push(`Nódulo descrito no exame anterior no ${locNod(x.n)} (${medidasTxt(x.mm)}) não identificado no presente exame.`));
    if (!linhas.length) return '';
    return `<div class="sec-titulo">Comparação com exame anterior (${dataBR(r.ant.data)})</div>
      <div class="td-comp-laudo">${linhas.map(l => `<p>${esc(l)}</p>`).join('')}</div>`;
  }
  /* Nota de uma linha para a conclusão, resumindo a comparação. */
  const NOTA_PREFIXO = 'Comparação com o exame de ';
  function listaN(arr) { return arr.length < 2 ? arr.join('') : arr.slice(0, -1).join(', ') + ' e ' + arr[arr.length - 1]; }
  function notaComparacao(r) {
    if (!r || !r.ant) return '';
    const cresc = [], red = [], est = [], novos = [];
    r.pares.forEach(p => {
      const nome = 'N' + (p.i + 1);
      if (!p.a) novos.push(nome);
      else if (p.cresc && p.cresc.status === 'crescimento') cresc.push(nome);
      else if (p.cresc && p.cresc.status === 'reducao') red.push(nome);
      else if (p.cresc) est.push(nome);
    });
    const sumidos = r.soAnteriores.map(x => x.n.lobo === 'Istmo' ? 'no istmo'
      : `no ${x.n.polo ? x.n.polo.toLowerCase() + ' do ' : ''}lobo ${x.n.lobo === 'D' ? 'direito' : 'esquerdo'}`);
    const partes = [];
    if (cresc.length) partes.push(`crescimento significativo de ${listaN(cresc)} (critério ACR)`);
    if (red.length) partes.push(`redução volumétrica de ${listaN(red)}`);
    if (est.length) {
      if (!cresc.length && !red.length && !novos.length && !sumidos.length) partes.push(est.length > 1 ? 'nódulos sem crescimento significativo (critério ACR)' : 'nódulo sem crescimento significativo (critério ACR)');
      else partes.push(`${listaN(est)} sem crescimento significativo`);
    }
    if (novos.length) partes.push(novos.length > 1 ? `nódulos novos: ${listaN(novos)}` : `nódulo novo: ${novos[0]}`);
    if (sumidos.length) partes.push(sumidos.length > 1 ? `nódulos anteriormente descritos ${listaN(sumidos)} não identificados` : `nódulo anteriormente descrito ${sumidos[0]} não identificado`);
    if (!partes.length) {
      if (!r.pares.length && !(r.ant.nodulosState || []).length) partes.push('sem formações nodulares em ambos os exames');
      else return ''; // nódulos sem medidas: nada a afirmar
    }
    return `${NOTA_PREFIXO}${dataBR(r.ant.data)}: ${partes.join('; ')}.`;
  }
  /** Mantém a nota de comparação como última linha da conclusão (some se desmarcada ou sem comparação). */
  function aplicarNotaConclusao(el) {
    if (!el || !comp.api) return;
    const nota = comp.notaConcl ? notaComparacao(calcularComparacao()) : '';
    const atuais = el.value.split('\n').filter(l => l.trim().startsWith(NOTA_PREFIXO));
    if (nota ? (atuais.length === 1 && atuais[0].trim() === nota) : !atuais.length) return; // já está certa: não mexe no que está sendo digitado
    const linhas = el.value.split('\n').filter(l => !l.trim().startsWith(NOTA_PREFIXO));
    while (linhas.length && !linhas[linhas.length - 1].trim()) linhas.pop();
    if (nota) linhas.push(nota);
    const novo = linhas.join('\n');
    if (novo !== el.value) el.value = novo;
  }
  const comparacao = { configurar: configurarComparacao, atualizar: atualizarComparacao, estado: estadoComparacao, restaurar: restaurarComparacao, laudoHTML: laudoComparacaoHTML, aplicarNota: aplicarNotaConclusao };

  /* ---------- Fase 4: telas, banco, avisos, rascunho, tema e zoom da prévia ---------- */
  const TELAS = {
    tireoide_doppler: { rotulo: '🫀 USG Tireoide com Doppler', curto: 'Tireoide com Doppler', url: 'ThyroDimona_ENCOR_1.html' },
    tireoide_sem_doppler: { rotulo: '🔬 USG Tireoide sem Doppler', curto: 'Tireoide sem Doppler', url: 'ThyroDimona_ENCOR_1.html?tipo=sem-doppler' },
    cervical: { rotulo: '🔍 USG Cervical', curto: 'Cervical', url: 'ThyroDimona_ENCOR_Cervical_16.html' }
  };
  let tela = null;      // { tipo, snap, restaurar } da página aberta
  let saindo = false;   // navegação pedida pelo próprio sistema (não perguntar de novo)

  /* Avisos discretos (no lugar das janelas que travam a tela) */
  function toast(msg, tipo) {
    let t = document.getElementById('td-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'td-toast'; t.setAttribute('role', 'status');
      t.addEventListener('click', () => t.classList.remove('td-toast-on'));
      document.body.appendChild(t);
    }
    t.className = 'td-toast' + (tipo === 'erro' ? ' td-toast-erro' : '');
    t.textContent = msg;
    void t.offsetWidth;
    t.classList.add('td-toast-on');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('td-toast-on'), Math.max(tipo === 'erro' ? 6000 : 3500, String(msg).length * 55));
  }
  function erro(msg) { aviso(msg, 'erro'); }
  window.showToast = msg => aviso(msg);

  /* Banco de exames (o mesmo modal nas três telas) */
  function abrirBanco() {
    const m = document.getElementById('modal-banco');
    if (!m) return;
    m.classList.add('open');
    renderBanco();
    const busca = document.getElementById('banco-busca'); if (busca) busca.focus();
    sincronizar().then(() => { if (m.classList.contains('open')) renderBanco(); });
  }
  function fecharBanco() { const m = document.getElementById('modal-banco'); if (m) m.classList.remove('open'); }
  function renderBanco() {
    const body = document.getElementById('banco-body');
    if (!body) return;
    const busca = chaveNome((document.getElementById('banco-busca') || {}).value || '');
    const db = lerBanco().filter(p => !busca || busca.split(' ').every(w => chaveNome(p.paciente).includes(w)));
    if (!db.length) { body.innerHTML = '<div style="text-align:center;color:var(--dim);padding:24px">Nenhum paciente encontrado.</div>'; return; }
    const grupos = {};
    db.forEach(p => { const k = chaveNome(p.paciente) || 'sem nome'; (grupos[k] = grupos[k] || []).push(p); });
    const quando = p => p.data || p.savedAt || '';
    Object.values(grupos).forEach(arr => arr.sort((a, b) => quando(b).localeCompare(quando(a))));
    const ordem = Object.values(grupos).sort((a, b) => quando(b[0]).localeCompare(quando(a[0])));
    body.innerHTML = ordem.map(exames => {
      const linhas = exames.map(p => {
        const t = TELAS[p.tipoExame || 'tireoide_doppler'];
        const id = esc(p.id);
        return `<div class="banco-exame-row">
          <span class="banco-exame-tipo">${t ? t.rotulo : esc(p.tipoExame)}</span>
          <span class="banco-exame-data">${p.data ? esc(p.data.split('-').reverse().join('/')) : '—'}</span>
          <span class="banco-exame-conv">${esc(p.convenio || '—')}</span>
          <button class="banco-exame-btn" onclick="TD.abrirExame('${id}')" title="Abrir para revisar ou corrigir este exame">✏️ Abrir</button>
          <button class="banco-exame-btn" onclick="TD.abrirExame('${id}',true)" title="Criar um exame novo com os dados deste (ex.: controle)">📄 Novo a partir deste</button>
          <button class="banco-exame-del" onclick="TD.excluirDoBanco('${id}')" title="Mover para a Lixeira">🗑</button>
        </div>`;
      }).join('');
      return `<div class="banco-group">
        <div class="banco-group-header" onclick="this.nextElementSibling.classList.toggle('open')">
          <span class="banco-group-name">${esc((exames[0].paciente || 'Sem nome').trim())}</span>
          <span class="banco-group-count">${exames.length} exame(s)</span>
        </div>
        <div class="banco-group-exames open">${linhas}</div>
      </div>`;
    }).join('');
  }
  function irPara(url) { saindo = true; location.href = url; }
  function abrirExame(id, comoNovo) {
    const p = lerBanco().find(x => String(x.id) === String(id));
    if (!p) { erro('Exame não encontrado no banco.'); return; }
    if (!podeSair()) return;
    const tipo = p.tipoExame || 'tireoide_doppler';
    if (tela && tipo === tela.tipo) {
      tela.restaurar(p);
      marcarLimpo();
      if (comoNovo) virarNovoExame(); else aviso('✏️ Editando o exame salvo. Para um exame de controle, use "Novo a partir deste" no Banco.');
      fecharBanco();
    } else {
      localStorage.setItem('thyrodimona_open_id', String(id));
      if (comoNovo) localStorage.setItem('thyrodimona_open_mode', 'copia');
      irPara((TELAS[tipo] || {}).url || location.href);
    }
  }
  function excluirDoBanco(id) {
    if (!confirm('Mover este exame para a Lixeira? Dá para recuperar depois pelo Banco → Lixeira.')) return;
    excluirExame(id).then(() => renderBanco());
    renderBanco();
  }

  /* Rascunho automático e aviso de alterações não salvas */
  const RASCUNHO_KEY = () => 'thyrodimona_rascunho_' + (tela ? tela.tipo : '');
  let base = null, ofertaPendente = false;
  function estadoAtual() {
    const s = tela.snap();
    ['comparacao', 'sigName', 'sigQual', 'sigCrm'].forEach(k => delete s[k]);
    return JSON.stringify(s);
  }
  function sujo() { try { return !!tela && base !== null && estadoAtual() !== base; } catch (e) { return false; } }
  function marcarLimpo() {
    if (!tela) return;
    try { base = estadoAtual(); } catch (e) { /* tela ainda montando */ }
    if (!ofertaPendente) localStorage.removeItem(RASCUNHO_KEY());
  }
  function podeSair() {
    if (!sujo()) return true;
    if (!confirm('Este laudo tem alterações não salvas. Descartar e continuar?')) return false;
    localStorage.removeItem(RASCUNHO_KEY()); // descartado de propósito: não oferecer de novo
    return true;
  }
  function guardarRascunho() {
    if (!tela || saindo || ofertaPendente || !sujo()) return;
    try { localStorage.setItem(RASCUNHO_KEY(), JSON.stringify({ snap: tela.snap(), em: Date.now() })); } catch (e) { /* sem espaço: segue */ }
  }
  function oferecerRascunho(r) {
    ofertaPendente = true;
    const d = new Date(r.em);
    const quando = d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const div = document.createElement('div');
    div.className = 'td-rascunho';
    div.innerHTML = `<div>📝 Há um laudo não salvo${r.snap.paciente ? ' de <b>' + esc(r.snap.paciente) + '</b>' : ''} (${quando}).</div>
      <button class="tbtn primary" data-r="sim">Recuperar</button><button class="tbtn" data-r="nao">Descartar</button>`;
    div.addEventListener('click', e => {
      const a = e.target.dataset.r; if (!a) return;
      ofertaPendente = false; div.remove();
      if (a === 'sim') { tela.restaurar(r.snap); aviso('📝 Rascunho recuperado. Lembre de salvar.'); }
      else localStorage.removeItem(RASCUNHO_KEY());
    });
    document.body.appendChild(div);
  }
  function iniciarRascunho() {
    let r = null;
    try { r = JSON.parse(localStorage.getItem(RASCUNHO_KEY()) || 'null'); } catch (e) { r = null; }
    marcarLimpo();
    if (r && r.snap && Date.now() - r.em < 7 * 864e5) {
      const s = Object.assign({}, r.snap); ['comparacao', 'sigName', 'sigQual', 'sigCrm'].forEach(k => delete s[k]);
      if (JSON.stringify(s) !== base) oferecerRascunho(r);
    }
    if (!ofertaPendente) localStorage.removeItem(RASCUNHO_KEY());
    setInterval(guardarRascunho, 4000);
    window.addEventListener('beforeunload', e => {
      if (saindo || !sujo()) return;
      guardarRascunho();
      e.preventDefault(); e.returnValue = '';
    });
  }

  /* Tema claro ou escuro (vale para todas as telas deste navegador) */
  const TEMA_KEY = 'thyrodimona_tema';
  document.documentElement.dataset.tema = localStorage.getItem(TEMA_KEY) || 'escuro';
  function alternarTema() {
    const novo = document.documentElement.dataset.tema === 'claro' ? 'escuro' : 'claro';
    document.documentElement.dataset.tema = novo;
    localStorage.setItem(TEMA_KEY, novo);
  }

  /* Zoom da prévia: "Ajustar" cabe a folha na largura da tela */
  const ZOOM_KEY = 'thyrodimona_zoom';
  function aplicarZoom() {
    const pane = document.getElementById('preview-pane');
    if (!pane) return;
    const modo = localStorage.getItem(ZOOM_KEY) || 'ajustar';
    const folha = 210 * 96 / 25.4;
    let z = modo === 'ajustar' ? (pane.clientWidth - 40) / folha : parseFloat(modo);
    z = Math.max(0.35, Math.min(modo === 'ajustar' ? 1 : 2, z || 1));
    pane.style.setProperty('--zoom', z.toFixed(3));
    const v = pane.querySelector('[data-z="v"]'); if (v) v.textContent = Math.round(z * 100) + '%';
    const f = pane.querySelector('[data-z="fit"]'); if (f) f.classList.toggle('on', modo === 'ajustar');
  }
  function montarZoom() {
    const pane = document.getElementById('preview-pane');
    if (!pane || pane.querySelector('.td-zoom')) return;
    const barra = document.createElement('div');
    barra.className = 'td-zoom';
    barra.innerHTML = '<button data-z="-" title="Diminuir">−</button><span data-z="v">100%</span><button data-z="+" title="Aumentar">+</button><button data-z="fit" title="Caber na largura da tela">Ajustar</button>';
    barra.addEventListener('click', e => {
      const z = e.target.dataset.z; if (!z || z === 'v') return;
      const atual = parseFloat(pane.style.getPropertyValue('--zoom')) || 1;
      localStorage.setItem(ZOOM_KEY, z === 'fit' ? 'ajustar' : String(Math.round((atual + (z === '+' ? 0.1 : -0.1)) * 10) / 10));
      aplicarZoom();
    });
    pane.prepend(barra);
    aplicarZoom();
    window.addEventListener('resize', aplicarZoom);
  }

  /* Topo: escolher o tipo de exame sem voltar à página inicial */
  function montarTopo() {
    const sel = document.getElementById('td-tipo-exame');
    if (sel && tela) {
      sel.innerHTML = Object.entries(TELAS).map(([k, t]) => `<option value="${k}" ${k === tela.tipo ? 'selected' : ''}>${t.curto}</option>`).join('');
      sel.addEventListener('change', () => {
        if (sel.value === tela.tipo) return;
        if (!podeSair()) { sel.value = tela.tipo; return; }
        irPara(TELAS[sel.value].url);
      });
    }
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (typeof window.salvarPaciente === 'function') window.salvarPaciente();
      }
      // Ctrl+P passa pela mesma checagem do botão (sexo, nome)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        imprimir();
      }
    });
    const m = document.getElementById('modal-banco');
    if (m) m.addEventListener('click', e => { if (e.target === m) fecharBanco(); });
  }

  /** Chamada por cada tela depois do init(). */
  function registrarTela(t) {
    tela = t;
    montarTopo();
    montarZoom();
    iniciarRascunho();
  }

  /* ---------- Fase 5: paginação do laudo ----------
     O laudo é dividido em unidades pequenas (título, parágrafo, linha de tabela,
     assinatura) e as páginas são montadas medindo na própria folha A4.
     Regras: título nunca fica sozinho no fim da página; tabela longa continua na
     página seguinte com o cabeçalho repetido; a assinatura sempre leva junto a
     última linha da conclusão; o rodapé fica preso ao pé de cada página; se só
     faltar um pouco de espaço, os espaços entre seções são apertados para caber. */
  function unidadesDoLaudo(caixa) {
    const uns = [];
    const add = (el, tipo) => uns.push({ el, tipo });
    [...caixa.children].forEach(el => {
      const c = el.classList;
      if (el.tagName === 'HR' || c.contains('brandfoot')) return;
      if (c.contains('sec-titulo')) return add(el, 'titulo');
      if (c.contains('concl-texto') || c.contains('td-comp-laudo')) {
        const tipo = c.contains('concl-texto') ? 'concl' : 'texto';
        const ps = [...el.children].filter(x => x.tagName === 'P');
        if (ps.length > 1) {
          ps.forEach(p => { const d = el.cloneNode(false); d.appendChild(p); add(d, tipo); });
          return;
        }
        return add(el, tipo);
      }
      if (el.tagName === 'TABLE') return add(el, 'tabela');
      if (c.contains('vol-resumo')) return add(el, 'cola');
      if (c.contains('obs-texto')) return add(el, 'obs');
      if (c.contains('sig-area')) return add(el, 'assinatura');
      add(el, 'texto');
    });
    return uns;
  }

  function cabeNaFolha(cont) {
    const ult = cont.lastElementChild;
    if (!ult) return true;
    const r = cont.getBoundingClientRect();
    const escala = cont.offsetHeight ? r.height / cont.offsetHeight : 1;
    const limite = r.bottom - parseFloat(getComputedStyle(cont).paddingBottom) * escala;
    return ult.getBoundingClientRect().bottom <= limite + 0.5;
  }

  // Deixa na folha as linhas da tabela que cabem; devolve uma tabela com o resto (ou null).
  function dividirTabela(tab, cont) {
    const corpo = tab.tBodies[0];
    if (!corpo || corpo.rows.length < 2) return null;
    const resto = tab.cloneNode(false);
    if (tab.tHead) resto.appendChild(tab.tHead.cloneNode(true));
    const corpoResto = corpo.cloneNode(false);
    resto.appendChild(corpoResto);
    while (corpo.rows.length > 1 && !cabeNaFolha(cont)) corpoResto.insertBefore(corpo.rows[corpo.rows.length - 1], corpoResto.firstChild);
    if (cabeNaFolha(cont) && corpoResto.rows.length) return resto;
    while (corpoResto.rows.length) corpo.appendChild(corpoResto.rows[0]); // nem uma linha coube: desfaz
    return null;
  }

  function novaFolha(pane, bgSrc, compacto, topo) {
    const folha = document.createElement('div');
    folha.className = 'a4 extra-page';
    const bg = document.createElement('img');
    bg.className = 'bg'; bg.src = bgSrc; bg.alt = '';
    folha.appendChild(bg);
    const cont = document.createElement('div');
    cont.className = 'content' + (compacto ? ' td-compacto' : '');
    cont.insertAdjacentHTML('beforeend', topo);
    folha.appendChild(cont);
    pane.appendChild(folha);
    return cont;
  }

  function montarFolhas(html, compacto) {
    const p1 = document.getElementById('a4p1'), p1c = document.getElementById('a4p1-content');
    const pane = document.getElementById('preview-pane');
    const caixa = document.createElement('div');
    caixa.innerHTML = html;
    const titulo = (caixa.querySelector('.laudo-title')?.textContent || '').trim();
    const dado = rotulo => {
      const row = [...caixa.querySelectorAll('.dado-row')].find(r => (r.querySelector('.dado-label')?.textContent || '').trim() === rotulo);
      return row ? (row.querySelector('.dado-val')?.textContent || '').replace(/\s+/g, ' ').trim() : '';
    };
    const paciente = esc(dado('Paciente:')), data = esc(dado('Data:').split('|')[0].trim());
    const topo = `<div class="td-cont-topo"><span class="td-cont-tit">${esc(titulo)} — continuação</span><span>Paciente: <b>${paciente}</b> · ${data}</span></div>`;
    const rodapeHTML = caixa.querySelector('.brandfoot')?.innerHTML || '';
    const fila = unidadesDoLaudo(caixa);
    const bgSrc = p1.querySelector('img.bg')?.getAttribute('src') || '';

    pane.querySelectorAll('.a4.extra-page').forEach(e => e.remove());
    const p2 = document.getElementById('a4p2');
    if (p2) p2.style.display = 'none';
    p1c.innerHTML = '';
    p1c.classList.toggle('td-compacto', compacto);
    const folhas = [p1c];
    let cont = p1c, naFolha = [];
    let i = 0;
    while (i < fila.length) {
      const u = fila[i];
      cont.appendChild(u.el);
      if (cabeNaFolha(cont) || !naFolha.length) { naFolha.push(i); i++; continue; }
      if (u.tipo === 'tabela') {
        const resto = dividirTabela(u.el, cont);
        if (resto) { naFolha.push(i); fila.splice(i + 1, 0, { el: resto, tipo: 'tabela' }); i++; continue; }
      }
      cont.removeChild(u.el);
      // quantas unidades do fim desta folha descem junto
      const tipoDe = k => fila[naFolha[naFolha.length - 1 - k]].tipo;
      let k = 0;
      const titulos = () => { while (k < naFolha.length && (tipoDe(k) === 'titulo' || (u.tipo === 'assinatura' && tipoDe(k) === 'obs'))) k++; };
      titulos();
      if (u.tipo === 'cola' && k < naFolha.length) { k++; titulos(); }
      if ((u.tipo === 'assinatura' || u.tipo === 'obs') && k < naFolha.length && tipoDe(k) === 'concl') { k++; titulos(); }
      if (k >= naFolha.length) k = 0; // não esvaziar a folha
      for (let j = 0; j < k; j++) cont.removeChild(fila[naFolha.pop()].el);
      i -= k;
      cont = novaFolha(pane, bgSrc, compacto, topo);
      folhas.push(cont);
      naFolha = [];
    }
    // rodapé e número de página
    const n = folhas.length;
    folhas.forEach((c, idx) => {
      const folha = c.parentElement;
      folha.querySelectorAll('.td-rodape').forEach(e => e.remove());
      folha.insertAdjacentHTML('beforeend', `<div class="td-rodape${n > 1 ? '' : ' td-rodape-unica'}"><div>${rodapeHTML}</div>`
        + (n > 1 ? `<div class="td-pag">Página ${idx + 1} de ${n}${idx < n - 1 ? ' · continua ›' : ''}</div>` : '') + `</div>`);
    });
    return n;
  }

  let paginarPendente = false;
  function paginar() {
    const html = window._lastRenderHtml;
    if (html === undefined || !document.getElementById('a4p1-content')) return;
    const normal = montarFolhas(html, false);
    if (normal > 1 && montarFolhas(html, true) >= normal) montarFolhas(html, false);
    // imagens (rubrica) que ainda carregam mudam a altura: refaz quando terminarem
    document.querySelectorAll('#preview-pane .a4 .content img').forEach(img => {
      if (img.complete || img.dataset.tdEspera) return;
      img.dataset.tdEspera = '1';
      img.addEventListener('load', () => {
        if (paginarPendente) return;
        paginarPendente = true;
        requestAnimationFrame(() => { paginarPendente = false; paginar(); });
      }, { once: true });
    });
  }

  /* ---------- Fase 6: agilidade no dia a dia ----------
     - Copiar o texto do laudo (para prontuário, FLUXUS, WhatsApp)
     - Imprimir sem o timbrado (papel já timbrado)
     - Sugestão de linfonodo suspeito (só sugere; quem marca é o médico)
     - Frases e textos editáveis pela tela, guardados no servidor (valem em qualquer computador) */

  /* Copiar texto */
  function textoDoLaudo() {
    const html = window._lastRenderHtml;
    if (!html) return '';
    const caixa = document.createElement('div');
    caixa.className = 'a4 td-copia';
    caixa.style.cssText = 'position:fixed;left:-10000px;top:0;height:auto;overflow:visible;box-shadow:none';
    caixa.innerHTML = '<div class="content">' + html + '</div>';
    caixa.querySelectorAll('.sig-area,img,.td-cont-topo,.td-rodape').forEach(e => e.remove());
    caixa.querySelectorAll('td,th').forEach(c => { c.textContent = c.textContent.replace(/\s+/g, ' ').trim(); });
    caixa.querySelectorAll('.dado-row,.dado-indicacao > div').forEach(r => { r.textContent = r.textContent.replace(/\s+/g, ' ').trim(); });
    document.body.appendChild(caixa);
    const titulos = new Set([...caixa.querySelectorAll('.sec-titulo')].map(e => e.innerText.trim()));
    const linhas = caixa.innerText.split('\n').map(l => l.replace(/\t/g, ' | ').replace(/[ \u00a0]+/g, ' ').trim()).filter(Boolean);
    caixa.remove();
    return linhas.map((l, i) => (i && titulos.has(l) ? '\n' : '') + l).join('\n');
  }
  function copiarTexto() {
    if (!exigirSexo()) return;
    const t = textoDoLaudo();
    if (!t) return erro('O laudo ainda está vazio.');
    const ok = () => aviso('📋 Texto do laudo copiado. Cole com Ctrl+V.');
    const plano = () => {
      const ta = document.createElement('textarea');
      ta.value = t; ta.style.cssText = 'position:fixed;left:-10000px';
      document.body.appendChild(ta); ta.select();
      let feito = false; try { feito = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      feito ? ok() : erro('Não consegui copiar. Tente de novo.');
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, plano); else plano();
  }

  /* Impressão com ou sem timbrado */
  function imprimirSemTimbrado() {
    document.body.classList.add('td-sem-timbrado');
    const tirar = () => { document.body.classList.remove('td-sem-timbrado'); window.removeEventListener('afterprint', tirar); };
    window.addEventListener('afterprint', tirar);
    imprimir();
    setTimeout(tirar, 1500); // alguns navegadores não avisam o fim da impressão
  }
  function montarBotoesExtras() {
    const imp = document.querySelector('.topbar [onclick="TD.imprimir()"], [onclick="TD.imprimir()"]');
    if (!imp || document.getElementById('td-imp-mais')) return;
    const grupo = document.createElement('span');
    grupo.className = 'td-imp-grupo';
    imp.replaceWith(grupo);
    grupo.appendChild(imp);
    imp.classList.add('td-imp-principal');
    const mais = document.createElement('button');
    mais.className = 'tbtn primary td-imp-mais'; mais.id = 'td-imp-mais'; mais.title = 'Outras opções de impressão'; mais.textContent = '▾';
    const menu = document.createElement('div');
    menu.className = 'td-menu';
    menu.innerHTML = '<button data-imp="com">🖨 Imprimir com timbrado</button><button data-imp="sem">📄 Imprimir sem timbrado (papel já timbrado)</button>';
    grupo.append(mais, menu);
    mais.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('open'); });
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-imp]'); if (!b) return;
      menu.classList.remove('open');
      b.dataset.imp === 'sem' ? imprimirSemTimbrado() : imprimir();
    });
    document.addEventListener('click', () => menu.classList.remove('open'));
    const cop = document.createElement('button');
    cop.className = 'tbtn'; cop.title = 'Copiar o texto do laudo para colar no prontuário'; cop.textContent = '📋 Copiar texto';
    cop.addEventListener('click', copiarTexto);
    grupo.after(cop);
  }

  /* Sugestão de linfonodo suspeito
     Eixo curto ≥ 10 mm (nível II: ≥ 11 mm, van den Brekel), forma arredondada (eixo longo/curto < 2)
     e achados da ETA 2013 (microcalcificações, degeneração cística, hiperecogenicidade, vascularização periférica). */
  function motivosLinfonodo(l) {
    if (!l) return [];
    const c = config(), m = [];
    const curto = +l.larg_mm || 0, longo = +l.comp_mm || 0;
    const nivelII = /^II\b/.test(String(l.cadeia || ''));
    const lim = nivelII ? (+c.linfoCurtoII || 11) : (+c.linfoCurto || 10);
    if (curto && curto >= lim) m.push(`eixo curto ${fmtMM(curto)} (≥ ${fmtMM(lim)}${nivelII ? ' no nível II' : ''})`);
    if (curto && longo) { const r = longo / curto; if (r < 2) m.push(`forma arredondada (eixo longo/curto ${r.toFixed(1).replace('.', ',')})`); }
    else if (l.forma === 'arredondado') m.push('forma arredondada');
    if (l.microcalc) m.push('microcalcificações');
    if (l.cistico) m.push('degeneração cística');
    if (l.hiperecog) m.push('hiperecogenicidade');
    if (l.vasc === 'periferica' || l.vasc === 'mista') m.push('vascularização periférica');
    return m;
  }
  function sugestaoLinfonodoHTML(l) {
    const m = l && l.aspecto !== 'suspeito' ? motivosLinfonodo(l) : [];
    return `<div class="td-linfo-sug" id="td-linfo-sug-${l ? l.id : ''}"${m.length ? '' : ' hidden'}>`
      + (m.length ? `💡 Sugere suspeito: ${esc(m.join('; '))}. <button class="td-link" onclick="setLinfo(${l.id},'aspecto','suspeito')">Marcar como suspeito</button>` : '')
      + `</div>`;
  }
  function atualizarSugestaoLinfonodo(l) {
    const el = l && document.getElementById('td-linfo-sug-' + l.id);
    if (el) el.outerHTML = sugestaoLinfonodoHTML(l);
  }

  /* Frases e textos editáveis */
  const FRASES_KEY = 'thyrodimona_frases_v1';
  const SECOES_FRASES = [
    { k: 'indicacoes', titulo: 'Indicações frequentes', campos: [['texto', 'Indicação', 'linha']], lista: true,
      ajuda: 'Aparecem no menu "Selecionar indicação frequente".' },
    { k: 'chips', titulo: 'Chips de conclusão', campos: [['l', '', 'linha'], ['neutra', 'Pode ficar junto com "aspecto normal" (ex.: correlação, controle)', 'check']], lista: true,
      ajuda: 'Os botões da aba Conclusão. Clicar põe ou tira a frase da conclusão (o ponto final entra sozinho).' },
    { k: 'achados', titulo: 'Achados prontos', lista: true,
      campos: [['label', 'Nome no menu', 'linha'], ['seg', 'Seção da descrição que ele preenche', 'seg'], ['desc', 'Texto na descrição', 'area'], ['concl', 'Linha na conclusão', 'area']],
      ajuda: 'O menu "Inserir achado": troca o texto de uma seção da descrição e acrescenta a linha na conclusão.' },
    { k: 'padroes', titulo: 'Texto padrão da descrição', campos: [['def', '', 'area']],
      ajuda: 'O texto de cada seção da descrição num exame novo (exame normal).' },
    { k: 'comentarios', titulo: 'Observações do rodapé', lista: true,
      campos: [['text', 'Texto', 'area'], ['active', 'Marcada em todo laudo novo', 'check']],
      ajuda: 'As notas com asterisco abaixo da conclusão.' },
    { k: 'tecnica', titulo: 'Técnica', campos: [['t', '', 'area']],
      ajuda: 'O parágrafo "Técnica" do laudo.' }
  ];
  let frases = null;          // { grupo, base, alvos, ... } registrado pela tela
  let frasesDados = lerJSON(FRASES_KEY, {}) || {};   // { dados: { tireoide: {...}, cervical: {...} }, salvoEm, pendente }

  const copiaProfunda = o => JSON.parse(JSON.stringify(o));
  function prefsGrupo() { return ((frasesDados.dados || {})[frases.grupo]) || {}; }

  /** Itens finais de uma seção: os do sistema (com as mudanças, sem os ocultos) e os novos. */
  function itensFinais(k, pref) {
    const p = pref[k] || {}, mod = p.mod || {}, ocultos = new Set(p.ocultos || []);
    const base = frases.base[k] || [];
    const sec = SECOES_FRASES.find(s => s.k === k);
    const lista = base.filter(b => !ocultos.has(b.id)).map(b => Object.assign({}, b, mod[b.id] || {}));
    if (sec.lista) (p.novos || []).forEach(n => { if (!ocultos.has(n.id)) lista.push(Object.assign({}, n)); });
    return lista;
  }

  // o estado da tela ainda não existe durante o registro (as variáveis são criadas depois)
  function lerEstado(f) { try { return f ? f() : null; } catch (e) { return null; } }
  function aplicarFrases() {
    if (!frases) return;
    const pref = prefsGrupo(), a = frases.alvos;
    const segs = new Set((frases.base.padroes || []).map(s => s.id));
    if (a.chips) a.chips.splice(0, a.chips.length, ...itensFinais('chips', pref).map(({ id, l, soDoppler, neutra }) => ({ id, l, soDoppler, neutra: !!neutra })));
    if (a.achados) a.achados.splice(0, a.achados.length, ...itensFinais('achados', pref).filter(f => segs.has(f.seg)));
    if (a.comentarios) {
      a.comentarios.splice(0, a.comentarios.length, ...itensFinais('comentarios', pref).map(c => ({ id: c.id, text: c.text, active: !!c.active })));
      const est = lerEstado(frases.estadoComentarios);
      if (est) a.comentarios.forEach(c => { if (est[c.id] === undefined) est[c.id] = c.active; });
    }
    if (a.padroes) {
      const antigos = {}; a.padroes.forEach(s => { antigos[s.key] = s.def; });
      const novos = {}; itensFinais('padroes', pref).forEach(s => { novos[s.id] = s.def; });
      a.padroes.forEach(s => { if (novos[s.key] != null) s.def = novos[s.key]; });
      const est = lerEstado(frases.estadoDesc);
      if (est) a.padroes.forEach(s => { if (est[s.key] && est[s.key].text === antigos[s.key]) est[s.key].text = s.def; });
    }
    const sel = document.getElementById('indicacao-select');
    if (sel && frases.base.indicacoes) {
      const primeira = sel.options[0] ? sel.options[0].outerHTML : '<option value="">— Selecionar —</option>';
      sel.innerHTML = primeira + itensFinais('indicacoes', pref).map(i => `<option>${esc(i.texto)}</option>`).join('');
    }
  }
  function tecnica(id) {
    if (!frases) return '';
    const t = itensFinais('tecnica', prefsGrupo()).find(x => x.id === id);
    return t ? esc(t.t) : '';
  }

  /** Chamada pela tela logo depois das listas de frases (antes do init). */
  function registrarFrases(cfg) {
    const a = cfg.alvos;
    const sel = document.getElementById('indicacao-select');
    const base = {
      indicacoes: sel ? [...sel.options].filter(o => o.value).map((o, i) => ({ id: 'i' + i, texto: o.textContent.trim() })) : [],
      chips: copiaProfunda(a.chips || []).map(c => Object.assign(c, { fixo: (cfg.fixos || []).includes(c.id) })),
      achados: copiaProfunda(a.achados || []),
      padroes: copiaProfunda(a.padroes || []).map(s => ({ id: s.key, titulo: s.titulo, def: s.def, soDoppler: s.soDoppler })),
      comentarios: copiaProfunda(a.comentarios || []),
      tecnica: copiaProfunda(cfg.tecnica || [])
    };
    frases = Object.assign({}, cfg, { base });
    aplicarFrases();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { montarBotoesExtras(); montarLinkFrases(); buscarFrases(); });
    else setTimeout(() => { montarBotoesExtras(); montarLinkFrases(); buscarFrases(); }, 0);
  }

  function gravarFrasesLocal() { try { localStorage.setItem(FRASES_KEY, JSON.stringify(frasesDados)); } catch (e) { console.warn(e); } }
  async function enviarFrases() {
    try {
      await chamar('PUT', 'api/preferencias/frases', { valor: frasesDados.dados || {}, salvoEm: frasesDados.salvoEm });
      frasesDados.pendente = false; gravarFrasesLocal();
      return true;
    } catch (e) { return false; }
  }
  async function buscarFrases() {
    if (frasesDados.pendente) { enviarFrases(); return; }
    let r;
    try { r = await chamar('GET', 'api/preferencias/frases'); } catch (e) { return; }
    if (!r || !r.valor || r.salvoEm === frasesDados.salvoEm) return;
    const antes = JSON.stringify(prefsGrupo());
    frasesDados = { dados: r.valor, salvoEm: r.salvoEm, pendente: false };
    gravarFrasesLocal();
    if (JSON.stringify(prefsGrupo()) !== antes) frasesMudaram();
  }
  function frasesMudaram() {
    aplicarFrases();
    if (typeof frases.reconstruir === 'function') frases.reconstruir();
    if (typeof window.render === 'function') window.render();
  }

  function montarLinkFrases() {
    const alvo = document.getElementById('concl-chips-container');
    if (!alvo || document.getElementById('td-link-frases')) return;
    const b = document.createElement('button');
    b.className = 'td-link'; b.id = 'td-link-frases'; b.textContent = '✎ Editar frases';
    b.style.cssText = 'float:right;margin-top:-2px';
    b.addEventListener('click', abrirFrases);
    const sec = alvo.previousElementSibling;
    if (sec && sec.classList.contains('sec')) sec.appendChild(b); else alvo.before(b);
  }

  /* Editor */
  let modalFrases = null, rasc = null, secAtual = 'chips';
  function abrirFrases() {
    if (!frases) return erro('Esta tela não tem frases para editar.');
    if (!modalFrases) {
      modalFrases = document.createElement('div');
      modalFrases.className = 'modal-overlay'; modalFrases.id = 'td-modal-frases';
      modalFrases.innerHTML = `<div class="modal td-modal td-frases">
        <button class="modal-close" data-f="fechar">✕</button>
        <h2>📝 Frases e textos do laudo</h2>
        <p class="td-sub" data-f="sub"></p>
        <div class="td-fr-wrap"><nav class="td-fr-nav"></nav><div class="td-fr-corpo"></div></div>
        <div class="td-acoes">
          <button class="tbtn esq warn" data-f="restaurar">Restaurar o padrão desta seção</button>
          <button class="tbtn" data-f="fechar">Cancelar</button>
          <button class="tbtn primary" data-f="salvar">💾 Salvar frases</button>
        </div></div>`;
      document.body.appendChild(modalFrases);
      modalFrases.addEventListener('click', cliqueFrases);
      modalFrases.addEventListener('input', editarFrase);
      modalFrases.addEventListener('change', editarFrase);
    }
    rasc = copiaProfunda(prefsGrupo());
    modalFrases.querySelector('[data-f="sub"]').textContent = (frases.grupo === 'cervical' ? 'USG Cervical' : 'USG Tireoide (com e sem Doppler)')
      + '. Ficam salvas no servidor e valem em qualquer computador. Laudos já salvos não mudam.';
    desenharFrases();
    modalFrases.classList.add('open');
  }
  function desenharFrases() {
    const secoes = SECOES_FRASES.filter(s => frases.base[s.k] && (frases.base[s.k].length || s.lista));
    if (!secoes.some(s => s.k === secAtual)) secAtual = secoes[0].k;
    modalFrases.querySelector('.td-fr-nav').innerHTML = secoes.map(s =>
      `<button class="${s.k === secAtual ? 'on' : ''}" data-sec="${s.k}">${s.titulo}</button>`).join('');
    const sec = SECOES_FRASES.find(s => s.k === secAtual);
    const p = rasc[sec.k] || {}, mod = p.mod || {}, ocultos = new Set(p.ocultos || []);
    const segs = frases.base.padroes || [];
    const campoHTML = (it, [c, rot, tipo], idx) => {
      const v = it[c];
      const nome = `data-id="${esc(it.id)}" data-c="${c}"`;
      if (tipo === 'check') return `<label class="td-fr-check"><input type="checkbox" ${nome} ${v ? 'checked' : ''} ${it.fixo ? 'disabled' : ''}> ${rot}</label>`;
      if (tipo === 'seg') return `<div><div class="lbl">${rot}</div><select ${nome} ${it._sistema ? 'disabled' : ''}>${segs.map(s => `<option value="${s.id}" ${s.id === v ? 'selected' : ''}>${esc(s.titulo)}</option>`).join('')}</select></div>`;
      const ro = it.fixo ? 'readonly title="Esta frase é usada pelas regras automáticas da conclusão e não pode ser mudada."' : '';
      return `<div>${rot ? `<div class="lbl">${rot}</div>` : ''}${tipo === 'area'
        ? `<textarea rows="${c === 'concl' || c === 'l' ? 2 : 3}" ${nome} ${ro}>${esc(v || '')}</textarea>`
        : `<input type="text" ${nome} value="${esc(v || '')}" ${ro}>`}</div>`;
    };
    const base = (frases.base[sec.k] || []).map(b => Object.assign({ _sistema: true }, b, mod[b.id] || {}, { _mudou: !!mod[b.id], _oculto: ocultos.has(b.id) }));
    const novos = sec.lista ? (p.novos || []).map(n => Object.assign({}, n)) : [];
    const cartao = it => `<div class="td-fr-item${it._oculto ? ' oculto' : ''}">
      <div class="td-fr-topo"><b>${esc(it.titulo || it.label || (it._sistema ? '' : 'Nova'))}</b>
        ${it.soDoppler ? '<span class="td-fr-tag">só com Doppler</span>' : ''}${it.fixo ? '<span class="td-fr-tag">fixa</span>' : ''}${!it._sistema ? '<span class="td-fr-tag novo">sua</span>' : ''}
        <span class="td-fr-acoes">
          ${it._sistema && it._mudou ? `<button class="td-link" data-original="${esc(it.id)}">voltar ao original</button>` : ''}
          ${it._sistema && sec.lista && !it.fixo ? `<button class="td-link" data-ocultar="${esc(it.id)}">${it._oculto ? 'mostrar' : 'ocultar'}</button>` : ''}
          ${!it._sistema ? `<button class="td-link td-fr-apagar" data-apagar="${esc(it.id)}">apagar</button>` : ''}
        </span></div>
      ${it._oculto ? '<div class="td-fr-ocultado">Oculta: não aparece na tela.</div>' : sec.campos.map(f => campoHTML(it, f)).join('')}
    </div>`;
    modalFrases.querySelector('.td-fr-corpo').innerHTML = `<p class="td-sub">${sec.ajuda}</p>`
      + base.concat(novos).map(cartao).join('')
      + (sec.lista ? `<button class="tbtn" data-f="adicionar" style="width:100%">+ Adicionar</button>` : '');
  }
  function secaoRasc(k) {
    const p = rasc[k] = rasc[k] || {};
    p.mod = p.mod || {}; p.ocultos = p.ocultos || []; p.novos = p.novos || [];
    return p;
  }
  function editarFrase(e) {
    const el = e.target, id = el.dataset.id, c = el.dataset.c;
    if (!id || !c) return;
    if (e.type === 'change' && el.type !== 'checkbox' && el.tagName !== 'SELECT') return;
    const v = el.type === 'checkbox' ? el.checked : el.value;
    const p = secaoRasc(secAtual);
    const novo = p.novos.find(n => n.id === id);
    if (novo) { novo[c] = v; return; }
    const b = (frases.base[secAtual] || []).find(x => x.id === id); if (!b) return;
    const m = p.mod[id] = p.mod[id] || {};
    if (v === b[c] || (v === '' && b[c] == null)) delete m[c]; else m[c] = v;
    if (!Object.keys(m).length) delete p.mod[id];
  }
  function cliqueFrases(e) {
    if (e.target === modalFrases) return fecharFrases();
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.sec) { secAtual = t.dataset.sec; return desenharFrases(); }
    const p = secaoRasc(secAtual);
    if (t.dataset.ocultar) { const i = p.ocultos.indexOf(t.dataset.ocultar); i < 0 ? p.ocultos.push(t.dataset.ocultar) : p.ocultos.splice(i, 1); return desenharFrases(); }
    if (t.dataset.original) { delete p.mod[t.dataset.original]; return desenharFrases(); }
    if (t.dataset.apagar) { if (!confirm('Apagar esta frase?')) return; p.novos = p.novos.filter(n => n.id !== t.dataset.apagar); return desenharFrases(); }
    const f = t.dataset.f;
    if (f === 'fechar') fecharFrases();
    if (f === 'adicionar') {
      const id = 'u' + Date.now().toString(36);
      const n = { indicacoes: { id, texto: '' }, chips: { id, l: '' }, comentarios: { id, text: '', active: false },
        achados: { id, label: '', seg: (frases.base.padroes[0] || {}).id, desc: '', concl: '' } }[secAtual];
      p.novos.push(n); desenharFrases();
      const campos = modalFrases.querySelectorAll(`[data-id="${id}"]`); if (campos[0]) campos[0].focus();
    }
    if (f === 'restaurar') {
      const nome = SECOES_FRASES.find(s => s.k === secAtual).titulo;
      if (!confirm(`Voltar "${nome}" ao texto original do sistema? As suas frases desta seção serão apagadas.`)) return;
      delete rasc[secAtual]; desenharFrases();
    }
    if (f === 'salvar') salvarFrases();
  }
  function limparRasc(r) {
    Object.keys(r).forEach(k => {
      const p = r[k] || {};
      if (p.novos) p.novos = p.novos.filter(n => (n.texto || n.l || n.text || n.label || n.desc || '').trim());
      if (p.novos && !p.novos.length) delete p.novos;
      if (p.mod && !Object.keys(p.mod).length) delete p.mod;
      if (p.ocultos && !p.ocultos.length) delete p.ocultos;
      if (!Object.keys(p).length) delete r[k];
    });
    return r;
  }
  async function salvarFrases() {
    frasesDados = { dados: Object.assign({}, frasesDados.dados || {}, { [frases.grupo]: limparRasc(rasc) }), salvoEm: new Date().toISOString(), pendente: true };
    gravarFrasesLocal();
    fecharFrases();
    frasesMudaram();
    const ok = await enviarFrases();
    aviso(ok ? '✅ Frases salvas no servidor.' : '💾 Frases salvas neste navegador. Vão para o servidor quando ele responder.');
  }
  function fecharFrases() { if (modalFrases) modalFrases.classList.remove('open'); }

  /* ---------- API pública ---------- */
  window.TD = {
    config, iniciarPagina, assinaturaHTML, imprimir, abrirConfig, hoje, virarNovoExame,
    driveFalhou, nenhumExclusivo, rotulosChips, alternarLinhaConclusao,
    exportarExame, importarExame, importarBanco, exportarBanco, mesclarBanco, aviso,
    salvarExame, excluirExame, sincronizar, abrirLixeira, trazerDoDrive, chaveNome,
    tirads, alternarFoco, focosSel, FOCOS, comparacao, esc,
    erro, registrarTela, marcarLimpo, abrirBanco, fecharBanco, renderBanco, abrirExame, excluirDoBanco, alternarTema, TELAS, paginar, tirarNormalContraditorio,
    copiarTexto, textoDoLaudo, imprimirSemTimbrado, registrarFrases, abrirFrases, tecnica, motivosLinfonodo, sugestaoLinfonodoHTML, atualizarSugestaoLinfonodo
  };
})();
