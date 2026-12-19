(function () {
  "use strict";

  var core = window.ColumnCore;
  var Papa = window.Papa;
  var XLSX = window.XLSX;

  var els = {};
  var noticeTimer = 0;
  var dragDepth = 0;
  var loading = false;
  var renderingSheet = false;
  var state = emptyState();
  var pixOpener = null;
  var copyTimer = 0;

  function emptyState() {
    return {
      fileName: "",
      kind: "",
      buffer: null,
      sheetNames: [],
      sheetName: "",
      encoding: "",
      delimiter: "",
      sourceColumns: [],
      columns: [],
      rows: [],
      ready: false,
      fitAll: false
    };
  }

  function byId(id) {
    var el = document.getElementById(id);
    if (!el) throw new Error("Elemento #" + id + " não encontrado.");
    return el;
  }

  function boot() {
    els.aviso = byId("aviso");
    els.avisoTexto = byId("aviso-texto");
    els.avisoFechar = byId("aviso-fechar");
    els.arquivo = byId("arquivo");
    els.nomeArquivo = byId("nome-arquivo");
    els.zona = byId("zona-arquivo");
    els.codificacao = byId("codificacao");
    els.separador = byId("separador");
    els.dicaLeitura = byId("dica-leitura");
    els.campoAba = byId("campo-aba");
    els.aba = byId("aba");
    els.salvarCsv = byId("salvar-csv");
    els.salvarExcel = byId("salvar-excel");
    els.salvarPerfil = byId("salvar-perfil");
    els.carregarPerfil = byId("carregar-perfil");
    els.arquivoPerfil = byId("arquivo-perfil");
    els.ajustar = byId("ajustar-largura");
    els.restaurar = byId("restaurar");
    els.buscaOrigem = byId("busca-origem");
    els.colunaOrigem = byId("coluna-origem");
    els.buscaDestino = byId("busca-destino");
    els.colunaDestino = byId("coluna-destino");
    els.mover = byId("mover");
    els.buscaRenomear = byId("busca-renomear");
    els.colunaRenomear = byId("coluna-renomear");
    els.novoNome = byId("novo-nome");
    els.renomear = byId("renomear");
    els.limpar = byId("limpar-campos");
    els.colunaOcultar = byId("coluna-ocultar");
    els.ocultar = byId("ocultar");
    els.mostrarTodas = byId("mostrar-todas");
    els.listaOcultas = byId("lista-ocultas");
    els.resumo = byId("resumo");
    els.statLinhas = byId("stat-linhas");
    els.statPreview = byId("stat-preview");
    els.statVisiveis = byId("stat-visiveis");
    els.statOcultas = byId("stat-ocultas");
    els.notaPreview = byId("nota-preview");
    els.estadoVazio = byId("estado-vazio");
    els.tabela = byId("tabela");
    els.ferramenta = byId("ferramenta");
    els.abrirPix = byId("abrir-pix");
    els.abrirPixRodape = byId("abrir-pix-rodape");
    els.pixBackdrop = byId("pix-backdrop");
    els.pixDialog = byId("pix-dialog");
    els.pixFechar = byId("pix-fechar");
    els.pixCopia = byId("pix-copia");
    els.pixChave = byId("pix-chave");
    els.copiarPix = byId("copiar-pix");
    els.copiarChave = byId("copiar-chave");
    els.pixStatus = byId("pix-status");

    bindPix();

    if (!core || !Papa || !XLSX) {
      notify(
        "Não foi possível carregar os scripts locais (Papa Parse, SheetJS ou o núcleo da ferramenta). Confira as pastas vendor/ e js/ e recarregue a página.",
        "error"
      );
      return;
    }

    bind();
    render();
  }

  function bind() {
    els.avisoFechar.addEventListener("click", clearNotice);
    els.arquivo.addEventListener("change", function () {
      var file = els.arquivo.files && els.arquivo.files[0];
      els.arquivo.value = "";
      if (file) loadFile(file);
    });
    els.codificacao.addEventListener("change", onCsvOptionChange);
    els.separador.addEventListener("change", onCsvOptionChange);
    els.aba.addEventListener("change", function () {
      if (renderingSheet) return;
      if (state.kind === "excel" && state.buffer) parseBuffer();
    });
    els.salvarCsv.addEventListener("click", exportCsv);
    els.salvarExcel.addEventListener("click", exportExcel);
    els.salvarPerfil.addEventListener("click", saveProfile);
    els.carregarPerfil.addEventListener("click", function () {
      if (!state.ready) {
        notify("Carregue uma planilha antes de aplicar um perfil.", "error");
        return;
      }
      els.arquivoPerfil.click();
    });
    els.arquivoPerfil.addEventListener("change", function () {
      var file = els.arquivoPerfil.files && els.arquivoPerfil.files[0];
      els.arquivoPerfil.value = "";
      if (file) loadProfile(file);
    });
    els.ajustar.addEventListener("click", function () {
      state.fitAll = true;
      fitWidths();
      notify("Largura ajustada ao texto da pré-visualização.", "success");
    });
    els.restaurar.addEventListener("click", function () {
      state.columns = core.restoreColumns(state.sourceColumns);
      state.fitAll = false;
      render();
      notify("Colunas restauradas para a ordem e os nomes originais do arquivo.", "success");
    });
    els.buscaOrigem.addEventListener("input", refreshSelects);
    els.buscaDestino.addEventListener("input", refreshSelects);
    els.buscaRenomear.addEventListener("input", refreshSelects);
    els.mover.addEventListener("click", onMove);
    els.renomear.addEventListener("click", onRename);
    els.novoNome.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        onRename();
      }
    });
    els.limpar.addEventListener("click", function () {
      els.buscaOrigem.value = "";
      els.buscaDestino.value = "";
      els.buscaRenomear.value = "";
      els.novoNome.value = "";
      refreshSelects();
    });
    els.ocultar.addEventListener("click", onHide);
    els.mostrarTodas.addEventListener("click", function () {
      state.columns = core.showAllColumns(state.columns);
      render();
      notify("Todas as colunas voltaram para a pré-visualização e para a exportação.", "success");
    });

    document.addEventListener("dragover", function (event) {
      event.preventDefault();
    });
    document.addEventListener("drop", function (event) {
      event.preventDefault();
    });
    els.zona.addEventListener("dragenter", function () {
      dragDepth += 1;
      els.zona.classList.add("is-dragover");
    });
    els.zona.addEventListener("dragleave", function () {
      dragDepth -= 1;
      if (dragDepth <= 0) {
        dragDepth = 0;
        els.zona.classList.remove("is-dragover");
      }
    });
    els.zona.addEventListener("drop", function (event) {
      event.preventDefault();
      dragDepth = 0;
      els.zona.classList.remove("is-dragover");
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) loadFile(file);
    });
  }

  function notify(message, type) {
    window.clearTimeout(noticeTimer);
    els.aviso.hidden = false;
    els.aviso.dataset.type = type || "info";
    els.aviso.setAttribute("role", type === "error" ? "alert" : "status");
    els.avisoTexto.textContent = message;
    els.ferramenta.dataset.notices = String(Number(els.ferramenta.dataset.notices || 0) + 1);
    if (type === "error") els.aviso.focus();
    if (type === "success") {
      noticeTimer = window.setTimeout(clearNotice, 7000);
    }
  }

  function clearNotice() {
    window.clearTimeout(noticeTimer);
    els.aviso.hidden = true;
    els.avisoTexto.textContent = "";
  }

  function setBusy(busy) {
    els.ferramenta.setAttribute("aria-busy", busy ? "true" : "false");
    els.arquivo.disabled = busy;
  }

  async function loadFile(file) {
    if (loading) return;
    var kind = core.fileKind(file.name);
    if (!kind) {
      notify("Formato não suportado. Use um arquivo .csv, .xlsx ou .xls.", "error");
      return;
    }
    if (file.size > core.MAX_SPREADSHEET_BYTES) {
      notify(core.fileTooLargeMessage(file.size, core.MAX_SPREADSHEET_BYTES), "error");
      return;
    }
    loading = true;
    setBusy(true);
    try {
      var buffer = await file.arrayBuffer();
      state = emptyState();
      state.fileName = file.name;
      state.kind = kind;
      state.buffer = buffer.slice(0);
      els.nomeArquivo.textContent = file.name;
      if (!buffer.byteLength) {
        render();
        notify("O arquivo está vazio.", "error");
        return;
      }
      parseBuffer();
    } catch (error) {
      state = emptyState();
      render();
      notify("Não foi possível ler o arquivo. Tente novamente ou escolha outro arquivo.", "error");
    } finally {
      loading = false;
      setBusy(false);
    }
  }

  function onCsvOptionChange() {
    if (state.kind !== "csv" || !state.buffer) return;
    parseBuffer();
  }

  function parseBuffer() {
    try {
      if (state.kind === "csv") readCsv(state.buffer);
      else readExcel(state.buffer, els.aba.value);
    } catch (error) {
      clearTable();
      notify(error && error.message ? error.message : "Não foi possível processar o arquivo.", "error");
    }
  }

  function readCsv(buffer) {
    var decoded;
    try {
      decoded = core.decodeCsvBuffer(buffer, els.codificacao.value);
    } catch (error) {
      clearTable();
      notify(error.message, "error");
      return;
    }
    if (!String(decoded.text || "").trim()) {
      clearTable();
      notify("O arquivo CSV está vazio.", "error");
      return;
    }

    var delimiterChoice = els.separador.value;
    var config = { header: false, skipEmptyLines: "greedy" };
    if (delimiterChoice === "tab") config.delimiter = "\t";
    else if (delimiterChoice !== "auto") config.delimiter = delimiterChoice;
    var result = Papa.parse(decoded.text, config);
    var classified = core.classifyPapaErrors(result.errors);
    if (classified.fatal) {
      clearTable();
      state.encoding = decoded.encoding;
      state.delimiter = result.meta && result.meta.delimiter ? result.meta.delimiter : "";
      render();
      notify(classified.fatal, "error");
      return;
    }

    var dataset = core.datasetFromMatrix(result.data);
    if (dataset.error) {
      clearTable();
      notify(dataset.error, "error");
      return;
    }
    state.sheetNames = [];
    state.sheetName = "";
    state.encoding = decoded.encoding;
    state.delimiter = (result.meta && result.meta.delimiter) || delimiterChoice;
    var warnings = (classified.warnings || []).concat(dataset.warnings || []);
    applyDataset(dataset, warnings, "Arquivo CSV carregado.");
  }

  function readExcel(buffer, preferred) {
    var workbook;
    try {
      workbook = XLSX.read(new Uint8Array(buffer.slice(0)), { type: "array", cellDates: true });
    } catch (error) {
      state.sheetNames = [];
      state.sheetName = "";
      clearTable();
      notify(core.excelErrorMessage(error), "error");
      return;
    }

    var names = workbook.SheetNames || [];
    if (!names.length) {
      state.sheetNames = [];
      state.sheetName = "";
      clearTable();
      notify("Este arquivo Excel não tem abas.", "error");
      return;
    }

    state.sheetNames = names.slice();
    var sheetName = names.indexOf(preferred) !== -1 ? preferred : names[0];
    state.sheetName = sheetName;
    state.encoding = "";
    state.delimiter = "";
    var sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      clearTable();
      notify('A aba "' + sheetName + '" não pôde ser lida.', "error");
      return;
    }

    var matrix;
    try {
      matrix = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: true,
        defval: null,
        blankrows: false
      });
    } catch (error) {
      clearTable();
      notify('Não foi possível ler os dados da aba "' + sheetName + '".', "error");
      return;
    }

    var dataset = core.datasetFromMatrix(matrix);
    if (dataset.error) {
      clearTable();
      notify('A aba "' + sheetName + '" não tem dados utilizáveis. ' + dataset.error, "error");
      return;
    }
    applyDataset(dataset, dataset.warnings || [], 'Aba "' + sheetName + '" carregada.');
  }

  function applyDataset(dataset, warnings, lead) {
    state.sourceColumns = dataset.columns.map(cloneColumn);
    state.columns = dataset.columns.map(cloneColumn);
    state.rows = dataset.rows;
    state.ready = true;
    state.fitAll = false;
    render();
    var text = [lead].concat(warnings || []).filter(Boolean).join(" ");
    notify(text, warnings && warnings.length ? "warning" : "success");
  }

  function cloneColumn(column) {
    return {
      index: column.index,
      originalName: column.originalName,
      name: column.name,
      hidden: Boolean(column.hidden)
    };
  }

  function clearTable() {
    state.sourceColumns = [];
    state.columns = [];
    state.rows = [];
    state.ready = false;
    state.fitAll = false;
    render();
  }

  function visibleColumns() {
    return state.columns.filter(function (column) {
      return !column.hidden;
    });
  }

  function render() {
    renderSheetControl();
    renderCsvOptions();
    renderSummary();
    renderTable();
    renderHidden();
    refreshSelects();
    updateButtons();
    if (state.fitAll) fitWidths();
  }

  function renderSheetControl() {
    renderingSheet = true;
    var multiple = state.sheetNames.length > 1;
    els.campoAba.hidden = !multiple;
    while (els.aba.firstChild) els.aba.removeChild(els.aba.firstChild);
    state.sheetNames.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      els.aba.appendChild(option);
    });
    if (state.sheetName && state.sheetNames.indexOf(state.sheetName) !== -1) {
      els.aba.value = state.sheetName;
    }
    renderingSheet = false;
  }

  function renderCsvOptions() {
    var lock = state.kind === "excel";
    els.codificacao.disabled = lock;
    els.separador.disabled = lock;
    if (lock) {
      els.dicaLeitura.textContent = "Opções de codificação e separador valem para CSV. Neste Excel, escolha a aba quando houver mais de uma.";
    } else {
      els.dicaLeitura.textContent = "Se os acentos saírem errados ou as colunas vierem juntas, mude a codificação ou o separador. A leitura é refeita na hora.";
    }
  }

  function encodingLabel(encoding) {
    if (encoding === "utf-8") return "UTF-8";
    if (encoding === "windows-1252") return "Windows-1252";
    if (encoding === "utf-16le" || encoding === "utf-16be") return "UTF-16";
    return encoding || "";
  }

  function renderSummary() {
    els.nomeArquivo.textContent = state.fileName || "Nenhum arquivo selecionado.";
    if (!state.fileName) {
      els.resumo.textContent = "Nenhum arquivo carregado.";
    } else {
      var bits = [state.fileName];
      if (state.kind === "excel" && state.sheetName) bits.push("Aba: " + state.sheetName);
      if (state.sheetNames.length > 1) bits.push(state.sheetNames.length + " abas no arquivo");
      if (state.kind === "csv" && state.encoding) bits.push("Codificação: " + encodingLabel(state.encoding));
      if (state.kind === "csv" && state.delimiter) bits.push("Separador: " + core.delimiterLabel(state.delimiter));
      els.resumo.textContent = bits.join(" · ");
    }

    if (!state.ready) {
      els.statLinhas.textContent = "—";
      els.statPreview.textContent = "—";
      els.statVisiveis.textContent = "—";
      els.statOcultas.textContent = "—";
      els.notaPreview.textContent = "";
      return;
    }

    var total = state.rows.length;
    var shown = Math.min(total, core.PREVIEW_LIMIT);
    var visible = visibleColumns().length;
    var hidden = state.columns.length - visible;
    els.statLinhas.textContent = core.formatCount(total);
    els.statPreview.textContent = core.formatCount(shown);
    els.statVisiveis.textContent = core.formatCount(visible);
    els.statOcultas.textContent = core.formatCount(hidden);
    els.notaPreview.textContent = core.previewNote(total, core.PREVIEW_LIMIT);
  }

  function renderTable() {
    var visible = visibleColumns();
    var showTable = state.ready && visible.length > 0;
    els.tabela.hidden = !showTable;
    els.estadoVazio.hidden = showTable;
    if (!state.fileName) {
      els.estadoVazio.textContent = "Carregue um CSV ou Excel para ver as colunas aqui. O arquivo permanece no seu navegador.";
    } else if (!state.ready) {
      els.estadoVazio.textContent = "Não há dados para mostrar. Veja o aviso acima.";
    } else {
      els.estadoVazio.textContent = "Todas as colunas estão ocultas.";
    }
    if (!showTable) {
      els.tabela.tHead.replaceChildren();
      els.tabela.tBodies[0].replaceChildren();
      els.tabela.removeAttribute("aria-rowcount");
      els.tabela.removeAttribute("aria-colcount");
      return;
    }

    els.tabela.setAttribute("aria-rowcount", String(state.rows.length + 1));
    els.tabela.setAttribute("aria-colcount", String(visible.length));

    var head = document.createElement("tr");
    visible.forEach(function (column, index) {
      var th = document.createElement("th");
      th.scope = "col";
      th.textContent = column.name;
      if (column.name.length > 40) th.title = column.name;
      th.addEventListener("dblclick", function () {
        fitWidths(index);
        notify('Largura da coluna "' + column.name + '" ajustada ao conteúdo visível.', "success");
      });
      head.appendChild(th);
    });
    els.tabela.tHead.replaceChildren(head);

    var body = document.createDocumentFragment();
    state.rows.slice(0, core.PREVIEW_LIMIT).forEach(function (row, rowIndex) {
      var tr = document.createElement("tr");
      tr.setAttribute("aria-rowindex", String(rowIndex + 2));
      visible.forEach(function (column) {
        var td = document.createElement("td");
        var text = core.formatCell(row[column.index]);
        td.textContent = text;
        if (text.length > 48 || /[\r\n]/.test(text)) td.title = text;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    els.tabela.tBodies[0].replaceChildren(body);
  }

  function renderHidden() {
    var hidden = state.columns.filter(function (column) {
      return column.hidden;
    });
    els.mostrarTodas.hidden = hidden.length === 0;
    els.listaOcultas.replaceChildren();
    if (!hidden.length) {
      var empty = document.createElement("li");
      empty.className = "muted";
      empty.textContent = "Nenhuma coluna oculta.";
      els.listaOcultas.appendChild(empty);
      return;
    }
    hidden.forEach(function (column) {
      var item = document.createElement("li");
      var button = document.createElement("button");
      button.type = "button";
      button.className = "ghost";
      button.textContent = "Mostrar " + column.name;
      button.addEventListener("click", function () {
        var result = core.setColumnHidden(state.columns, column.name, false);
        if (result.error) {
          notify(result.error, "error");
          return;
        }
        state.columns = result.columns;
        render();
        notify('Coluna "' + column.name + '" visível de novo.', "success");
      });
      item.appendChild(button);
      els.listaOcultas.appendChild(item);
    });
  }

  function fillSelect(select, names, includeFinal) {
    var current = select.value;
    while (select.firstChild) select.removeChild(select.firstChild);
    if (includeFinal) {
      var end = document.createElement("option");
      end.value = core.FINAL_POSITION;
      end.textContent = "No final";
      select.appendChild(end);
    }
    names.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
    var values = Array.prototype.map.call(select.options, function (option) {
      return option.value;
    });
    if (values.indexOf(current) !== -1) select.value = current;
    else if (select.options.length) select.selectedIndex = 0;
  }

  function refreshSelects() {
    var origin = core.filterColumnNames(state.columns, els.buscaOrigem.value, false);
    var destination = core.filterColumnNames(state.columns, els.buscaDestino.value, true);
    var rename = core.filterColumnNames(state.columns, els.buscaRenomear.value, false);
    var hide = core.filterColumnNames(state.columns, "", false);
    fillSelect(els.colunaOrigem, origin.names, false);
    fillSelect(els.colunaDestino, destination.names, destination.includeFinal);
    fillSelect(els.colunaRenomear, rename.names, false);
    fillSelect(els.colunaOcultar, hide.names, false);
  }

  function updateButtons() {
    var visible = visibleColumns().length;
    var ready = state.ready && state.columns.length > 0;
    els.salvarCsv.disabled = !ready;
    els.salvarExcel.disabled = !ready;
    els.salvarPerfil.disabled = !ready;
    els.ajustar.disabled = !ready || visible === 0;
    els.restaurar.disabled = !ready;
    els.mover.disabled = !ready || visible < 2;
    els.renomear.disabled = !ready || visible === 0;
    els.limpar.disabled = !ready;
    els.ocultar.disabled = !ready || visible === 0;
    els.buscaOrigem.disabled = !ready;
    els.buscaDestino.disabled = !ready;
    els.buscaRenomear.disabled = !ready;
    els.novoNome.disabled = !ready;
    els.colunaOrigem.disabled = !ready;
    els.colunaDestino.disabled = !ready;
    els.colunaRenomear.disabled = !ready;
    els.colunaOcultar.disabled = !ready;
  }

  function onMove() {
    var result = core.moveColumns(state.columns, els.colunaOrigem.value, els.colunaDestino.value);
    if (result.error) {
      notify(result.error, "error");
      return;
    }
    state.columns = result.columns;
    render();
    notify("Coluna movida.", "success");
  }

  function onRename() {
    var currentName = els.colunaRenomear.value;
    var current = state.columns.find(function (column) {
      return column.name === currentName;
    });
    var result = core.renameColumn(state.columns, currentName, els.novoNome.value);
    if (result.error) {
      notify(result.error, "error");
      return;
    }
    var renamed = current
      ? result.columns.find(function (column) {
          return column.index === current.index;
        })
      : null;
    state.columns = result.columns;
    els.novoNome.value = "";
    render();
    notify('Coluna renomeada para "' + (renamed ? renamed.name : "novo nome") + '".', "success");
  }

  function onHide() {
    var name = els.colunaOcultar.value;
    var result = core.setColumnHidden(state.columns, name, true);
    if (result.error) {
      notify(result.error, "error");
      return;
    }
    state.columns = result.columns;
    render();
    notify('Coluna "' + name + '" oculta. Ela saiu da pré-visualização e da exportação.', "success");
  }

  function exportCsv() {
    if (!ensureExport()) return;
    var csv = core.buildCsv(state.columns, state.rows);
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    downloadBlob(blob, core.downloadName(state.fileName, "csv"));
    notify("CSV exportado.", "success");
  }

  function exportExcel() {
    if (!ensureExport()) return;
    var matrix = core.buildExportMatrix(state.columns, state.rows);
    var sheet = XLSX.utils.aoa_to_sheet(matrix);
    var book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, core.safeSheetName(state.sheetName || "Dados"));
    var out = XLSX.write(book, { bookType: "xlsx", type: "array" });
    var blob = new Blob([out], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    downloadBlob(blob, core.downloadName(state.fileName, "xlsx"));
    notify("Excel exportado.", "success");
  }

  function ensureExport() {
    if (!state.ready || !state.columns.length) {
      notify("Não há dados para exportar.", "error");
      return false;
    }
    if (!visibleColumns().length) {
      notify("Não há colunas visíveis para exportar.", "error");
      return false;
    }
    return true;
  }

  function saveProfile() {
    if (!state.ready || !state.columns.length) {
      notify("Carregue uma planilha antes de salvar um perfil.", "error");
      return;
    }
    var json = JSON.stringify(core.serializeProfile(state.columns), null, 2) + "\n";
    var blob = new Blob([json], { type: "application/json;charset=utf-8" });
    downloadBlob(blob, core.downloadName(state.fileName, "json").replace(/-reorganizado\.json$/, "-perfil.json"));
    notify("Perfil salvo. Ele guarda só a organização das colunas, não as células.", "success");
  }

  async function loadProfile(file) {
    if (!state.ready) {
      notify("Carregue uma planilha antes de aplicar um perfil.", "error");
      return;
    }
    if (file.size > core.MAX_PROFILE_BYTES) {
      notify(core.fileTooLargeMessage(file.size, core.MAX_PROFILE_BYTES), "error");
      return;
    }
    try {
      var text = await file.text();
      var result = core.applyProfile(state.sourceColumns, text);
      if (result.error) {
        notify(result.error, "error");
        return;
      }
      state.columns = result.columns;
      state.fitAll = false;
      render();
      var warnings = result.warnings || [];
      var lead = "Perfil aplicado sobre os nomes originais deste arquivo.";
      notify([lead].concat(warnings).join(" "), warnings.length ? "warning" : "success");
    } catch (error) {
      notify("Não foi possível ler o perfil. Confira se o arquivo é um JSON exportado por esta ferramenta.", "error");
    }
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function fitWidths(onlyIndex) {
    var headRow = els.tabela.tHead.rows[0];
    if (!headRow || !headRow.cells.length) return;
    var canvas = fitWidths.canvas || (fitWidths.canvas = document.createElement("canvas"));
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    var headStyle = window.getComputedStyle(headRow.cells[0]);
    var bodyCell = els.tabela.tBodies[0].rows[0] && els.tabela.tBodies[0].rows[0].cells[0];
    var bodyStyle = bodyCell ? window.getComputedStyle(bodyCell) : headStyle;
    var indexes = onlyIndex === undefined ? Array.prototype.map.call(headRow.cells, function (_, index) { return index; }) : [onlyIndex];
    indexes.forEach(function (index) {
      var th = headRow.cells[index];
      if (!th) return;
      ctx.font = headStyle.fontWeight + " " + headStyle.fontSize + " " + headStyle.fontFamily;
      var max = ctx.measureText(th.textContent || "").width;
      ctx.font = bodyStyle.fontWeight + " " + bodyStyle.fontSize + " " + bodyStyle.fontFamily;
      Array.prototype.forEach.call(els.tabela.tBodies[0].rows, function (row) {
        var cell = row.cells[index];
        if (!cell) return;
        max = Math.max(max, ctx.measureText(cell.textContent || "").width);
      });
      var width = Math.round(Math.min(Math.max(max + 28, 96), 420));
      th.style.width = width + "px";
      th.style.minWidth = width + "px";
    });
  }

  function syncPixText() {
    var pix = window.PixApoio;
    if (!pix) return;
    els.pixCopia.textContent = pix.buildPixPayload();
    els.pixChave.textContent = pix.PIX_KEY;
  }

  function pixBackground() {
    return [
      document.querySelector(".skip-link"),
      document.querySelector(".site-header"),
      document.querySelector("main"),
      document.querySelector(".site-footer")
    ].filter(Boolean);
  }

  function openPix(opener) {
    pixOpener = opener || document.activeElement;
    syncPixText();
    els.pixBackdrop.hidden = false;
    document.body.classList.add("pix-open");
    pixBackground().forEach(function (el) {
      el.inert = true;
    });
    els.abrirPix.setAttribute("aria-expanded", "true");
    els.abrirPixRodape.setAttribute("aria-expanded", "true");
    els.pixDialog.focus();
  }

  function resetCopyButtons() {
    window.clearTimeout(copyTimer);
    [els.copiarPix, els.copiarChave].forEach(function (button) {
      button.textContent = button.getAttribute("data-label");
      button.classList.remove("is-copied");
    });
  }

  function closePix() {
    if (els.pixBackdrop.hidden) return;
    els.pixBackdrop.hidden = true;
    document.body.classList.remove("pix-open");
    pixBackground().forEach(function (el) {
      el.inert = false;
    });
    els.abrirPix.setAttribute("aria-expanded", "false");
    els.abrirPixRodape.setAttribute("aria-expanded", "false");
    els.pixStatus.textContent = "";
    resetCopyButtons();
    if (pixOpener && typeof pixOpener.focus === "function") pixOpener.focus();
  }

  function pixFocusable() {
    return Array.prototype.filter.call(
      els.pixDialog.querySelectorAll("button, [href], input, select, textarea"),
      function (el) {
        return !el.disabled && el.getAttribute("aria-hidden") !== "true";
      }
    );
  }

  function onPixKeydown(event) {
    if (els.pixBackdrop.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closePix();
      return;
    }
    if (event.key !== "Tab") return;
    var items = pixFocusable();
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    var atEdge = event.shiftKey
      ? document.activeElement === first || document.activeElement === els.pixDialog
      : document.activeElement === last;
    if (!atEdge) return;
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }

  function selectNode(el) {
    var range = document.createRange();
    range.selectNodeContents(el);
    var selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    area.style.position = "fixed";
    area.style.opacity = "0";
    els.pixDialog.appendChild(area);
    area.focus();
    area.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  function markCopied(button, message) {
    resetCopyButtons();
    button.textContent = "Copiado";
    button.classList.add("is-copied");
    els.pixStatus.textContent = message;
    copyTimer = window.setTimeout(function () {
      button.textContent = button.getAttribute("data-label");
      button.classList.remove("is-copied");
    }, 2000);
  }

  function copyPixValue(text, button, source, message) {
    function finish(ok) {
      if (els.pixBackdrop.hidden) return;
      button.focus();
      if (!ok) {
        selectNode(source);
        els.pixStatus.textContent = "Não foi possível copiar. O código foi selecionado para você copiar manualmente.";
        return;
      }
      markCopied(button, message);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        finish(true);
      }).catch(function () {
        finish(fallbackCopy(text));
      });
      return;
    }
    finish(fallbackCopy(text));
  }

  function bindPix() {
    syncPixText();
    els.abrirPix.addEventListener("click", function () {
      openPix(els.abrirPix);
    });
    els.abrirPixRodape.addEventListener("click", function () {
      openPix(els.abrirPixRodape);
    });
    els.pixFechar.addEventListener("click", closePix);
    els.pixBackdrop.addEventListener("click", function (event) {
      if (event.target === els.pixBackdrop) closePix();
    });
    els.copiarPix.addEventListener("click", function () {
      copyPixValue(
        (els.pixCopia.textContent || "").trim(),
        els.copiarPix,
        els.pixCopia,
        "Pix Copia e Cola copiado."
      );
    });
    els.copiarChave.addEventListener("click", function () {
      copyPixValue(
        (els.pixChave.textContent || "").trim(),
        els.copiarChave,
        els.pixChave,
        "Chave aleatória copiada."
      );
    });
    document.addEventListener("keydown", onPixKeydown);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
