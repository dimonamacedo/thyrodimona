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
    linhaInferior: 'CRM-BA 27596 · Endocrinologia',
    rubricaLargura: 24,  // mm: largura da rubrica sobre o carimbo (estilo fluxus)
    rubricaSobre: 10,    // mm que a rubrica desce sobre o carimbo
    icp: false           // linha "Assinado digitalmente (ICP-Brasil)": só se o PDF for assinado com certificado
  };

  let cache = null;
  let imgUrl = null; // blob: URL da imagem (evita copiar a imagem inteira a cada render)

  function config() {
    if (!cache) {
      let salvo = {};
      try { salvo = JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {}; } catch (e) { salvo = {}; }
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
    setCampo('numExame', '');
    if (typeof window.render === 'function') window.render();
    aviso('📄 Exame novo criado a partir do anterior. Atualize os dados e salve.');
  }

  /* ---------- Impressão ---------- */
  function imprimir() {
    const pac = document.getElementById('paciente');
    if (pac && !pac.value.trim() && !confirm('O nome do paciente está vazio. Imprimir mesmo assim?')) return;
    window.print();
  }

  /* ---------- Avisos ---------- */
  function aviso(msg) {
    // Durante o carregamento a função showToast (definida mais abaixo na página) ainda não existe
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', () => aviso(msg)); return; }
    if (typeof window.showToast === 'function') window.showToast(msg);
    else alert(msg);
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
        try { snap = JSON.parse(ev.target.result); } catch (x) { alert('Arquivo inválido.'); return; }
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
    if (!validos.length) { alert('Nenhum exame encontrado neste arquivo.'); return; }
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
    try {
      localStorage.setItem(BANCO_KEY, JSON.stringify(Array.from(porId.values())));
    } catch (e) {
      alert('Não foi possível importar: o espaço do navegador está cheio.'); return;
    }
    if (typeof window.renderBanco === 'function' && document.getElementById('banco-body')) window.renderBanco();
    let drive = false;
    try { drive = !!gdriveToken; } catch (e) { /* tela sem Drive */ }
    if (drive && typeof window.salvarNoDriveQuieto === 'function') window.salvarNoDriveQuieto();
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
        try { dados = JSON.parse(ev.target.result); } catch (x) { alert('Arquivo inválido.'); return; }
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
        img.onerror = () => alert('Não consegui abrir esta imagem. Tente JPG ou PNG.');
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
    ['nome', 'qual', 'crm', 'executante', 'carimboNome', 'carimboCrm', 'nomeCompleto', 'linhaInferior'].forEach(k => { if (document.activeElement !== q(k)) q(k).value = r[k] || ''; });
    q('estilo').value = r.estilo; q('icp').checked = !!r.icp;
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
      alert('Não foi possível salvar: o espaço do navegador está cheio. Tente uma imagem menor.');
      return;
    }
    fecharConfig();
    iniciarPagina();
    if (typeof window.render === 'function') window.render();
    aviso('✅ Configurações salvas.');
  }

  /* ---------- API pública ---------- */
  window.TD = {
    config, iniciarPagina, assinaturaHTML, imprimir, abrirConfig, hoje, virarNovoExame,
    driveFalhou, nenhumExclusivo, rotulosChips, alternarLinhaConclusao,
    exportarExame, importarExame, importarBanco, exportarBanco, mesclarBanco, aviso
  };
})();
