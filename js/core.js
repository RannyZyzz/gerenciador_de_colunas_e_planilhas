(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ColumnCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PREVIEW_LIMIT = 100;
  var FINAL_POSITION = "__final__";
  var MAX_SPREADSHEET_BYTES = 32 * 1024 * 1024;
  var MAX_PROFILE_BYTES = 2 * 1024 * 1024;

  function isBlank(value) {
    if (value === null || value === undefined) return true;
    if (typeof value === "string") return value.trim() === "";
    return false;
  }

  function pad(number) {
    return String(number).padStart(2, "0");
  }

  function formatDate(date) {
    var y = date.getFullYear();
    var m = pad(date.getMonth() + 1);
    var d = pad(date.getDate());
    var hours = date.getHours();
    var minutes = date.getMinutes();
    var seconds = date.getSeconds();
    if (hours === 0 && minutes === 0 && seconds === 0) {
      return y + "-" + m + "-" + d;
    }
    return y + "-" + m + "-" + d + " " + pad(hours) + ":" + pad(minutes) + ":" + pad(seconds);
  }

  function formatCell(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : formatDate(value);
    return String(value);
  }

  function exportCell(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") return Number.isFinite(value) ? value : "";
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value;
    return value;
  }

  function escapeCsvField(value) {
    var text = formatCell(value);
    if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  function visibleColumns(columns) {
    return columns.filter(function (column) {
      return !column.hidden;
    });
  }

  function buildExportMatrix(columns, rows) {
    var visible = visibleColumns(columns);
    var header = visible.map(function (column) {
      return column.name;
    });
    var body = rows.map(function (row) {
      return visible.map(function (column) {
        return exportCell(row[column.index]);
      });
    });
    return [header].concat(body);
  }

  function buildCsv(columns, rows) {
    var matrix = buildExportMatrix(columns, rows);
    var lines = matrix.map(function (row) {
      return row.map(escapeCsvField).join(",");
    });
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function asRow(row) {
    return Array.isArray(row) ? row : [row];
  }

  function headerLabel(cell, index) {
    var text = formatCell(cell).replace(/[\r\n]+/g, " ").trim();
    if (!text) return { name: "Coluna " + (index + 1), generated: true };
    return { name: text, generated: false };
  }

  function datasetFromMatrix(matrix) {
    if (!Array.isArray(matrix) || matrix.length === 0) {
      return { error: "O arquivo está vazio ou não tem linhas utilizáveis." };
    }

    var rowsIn = matrix.map(asRow);
    var headerRow = rowsIn[0];
    var bodyIn = rowsIn.slice(1).filter(function (row) {
      return row.some(function (cell) {
        return !isBlank(cell);
      });
    });
    var width = bodyIn.reduce(function (max, row) {
      return Math.max(max, row.length);
    }, headerRow.length);

    if (!width) {
      return { error: "O arquivo está vazio ou não tem colunas." };
    }

    var rows = bodyIn.map(function (row) {
      var out = new Array(width);
      for (var i = 0; i < width; i += 1) {
        out[i] = i < row.length ? normalizeStoredCell(row[i]) : null;
      }
      return out;
    });

    var draft = [];
    for (var index = 0; index < width; index += 1) {
      var cell = index < headerRow.length ? headerRow[index] : null;
      var label = headerLabel(cell, index);
      var columnEmpty = bodyIn.every(function (row) {
        return isBlank(index < row.length ? row[index] : null);
      });
      if (label.generated && columnEmpty) continue;
      draft.push({ index: index, label: label });
    }

    if (!draft.length) {
      return { error: "Não foi possível identificar colunas neste arquivo." };
    }

    var used = new Set();
    var warnings = [];
    var columns = draft.map(function (item) {
      var name = item.label.name;
      var unique = name;
      var suffix = 2;
      while (used.has(unique)) {
        unique = name + " (" + suffix + ")";
        suffix += 1;
      }
      if (unique !== name) {
        warnings.push(
          'O cabeçalho duplicado "' + name + '" foi diferenciado para "' + unique + '" nesta leitura.'
        );
      } else if (item.label.generated) {
        warnings.push(
          "A coluna " +
            (item.index + 1) +
            ' não tinha cabeçalho e recebeu o nome "' +
            unique +
            '".'
        );
      }
      used.add(unique);
      return {
        index: item.index,
        originalName: unique,
        name: unique,
        hidden: false
      };
    });

    if (!rows.length) {
      warnings.push("O arquivo tem cabeçalhos, mas nenhuma linha de dados.");
    }

    return { columns: columns, rows: rows, warnings: warnings };
  }

  function normalizeStoredCell(value) {
    if (value === undefined || value === null) return null;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string" || typeof value === "boolean") return value;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    return String(value);
  }

  function toBytes(buffer) {
    if (buffer instanceof Uint8Array) return buffer;
    if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
    throw new Error("Não foi possível ler os bytes do arquivo.");
  }

  function hasPrefix(bytes, prefix) {
    if (bytes.length < prefix.length) return false;
    for (var i = 0; i < prefix.length; i += 1) {
      if (bytes[i] !== prefix[i]) return false;
    }
    return true;
  }

  function decodeWith(bytes, encoding, fatal) {
    var options = fatal ? { fatal: true } : undefined;
    return new TextDecoder(encoding, options).decode(bytes);
  }

  function decodeCsvBuffer(buffer, encoding) {
    var bytes = toBytes(buffer);
    var choice = String(encoding || "auto");

    if (choice === "auto") {
      if (hasPrefix(bytes, [0xef, 0xbb, 0xbf])) {
        try {
          return { text: decodeWith(bytes.subarray(3), "utf-8", true), encoding: "utf-8" };
        } catch (error) {
          throw new Error("O arquivo declara UTF-8 (BOM), mas o conteúdo não é UTF-8 válido.");
        }
      }
      if (hasPrefix(bytes, [0xff, 0xfe])) {
        return { text: decodeWith(bytes.subarray(2), "utf-16le", false), encoding: "utf-16le" };
      }
      if (hasPrefix(bytes, [0xfe, 0xff])) {
        return { text: decodeWith(bytes.subarray(2), "utf-16be", false), encoding: "utf-16be" };
      }
      try {
        return { text: decodeWith(bytes, "utf-8", true), encoding: "utf-8" };
      } catch (error) {
        return { text: decodeWith(bytes, "windows-1252", false), encoding: "windows-1252" };
      }
    }

    if (choice === "utf-8") {
      var utf8 = hasPrefix(bytes, [0xef, 0xbb, 0xbf]) ? bytes.subarray(3) : bytes;
      try {
        return { text: decodeWith(utf8, "utf-8", true), encoding: "utf-8" };
      } catch (error) {
        throw new Error(
          "Este arquivo não está em UTF-8 válido. Escolha Windows-1252 ou a detecção automática."
        );
      }
    }

    if (choice === "windows-1252") {
      return { text: decodeWith(bytes, "windows-1252", false), encoding: "windows-1252" };
    }

    if (choice === "utf-16le") {
      var utf16 = hasPrefix(bytes, [0xff, 0xfe]) ? bytes.subarray(2) : bytes;
      return { text: decodeWith(utf16, "utf-16le", false), encoding: "utf-16le" };
    }

    throw new Error("Codificação não suportada.");
  }

  function classifyPapaErrors(errors) {
    var list = errors || [];
    var codes = new Set(
      list.map(function (error) {
        return error && error.code;
      })
    );
    if (codes.has("MissingQuotes") || codes.has("InvalidQuotes")) {
      return {
        fatal:
          "O CSV está malformado: há aspas que não fecham. Gere o arquivo de novo a partir da planilha original."
      };
    }
    if (codes.has("UndetectableDelimiter")) {
      return {
        fatal:
          "Não foi possível identificar o separador do CSV. Escolha vírgula, ponto e vírgula, tabulação ou barra vertical e tente de novo."
      };
    }
    if (!list.length) return { warnings: [] };
    return {
      warnings: [
        "O CSV tem inconsistências de colunas em algumas linhas. Os dados legíveis foram carregados mesmo assim."
      ]
    };
  }

  function sanitizeColumnName(value) {
    return String(value == null ? "" : value)
      .replace(/[\r\n]+/g, " ")
      .trim();
  }

  function asProfileEntry(item, index) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Perfil inválido. Cada coluna precisa ser um objeto.");
    }
    var originalName = sanitizeColumnName(item.originalName != null ? item.originalName : item.old_name);
    var name = sanitizeColumnName(item.name != null ? item.name : item.new_name) || originalName;
    if (!originalName && !name) {
      throw new Error("Perfil inválido. Há uma coluna sem nome.");
    }
    var orderValue = item.order != null ? item.order : item.new_index != null ? item.new_index : index;
    var order = Number(orderValue);
    return {
      originalName: originalName || name,
      name: name,
      order: Number.isFinite(order) ? order : index,
      hidden: Boolean(item.hidden)
    };
  }

  function parseProfile(profileValue) {
    var data = profileValue;
    if (typeof profileValue === "string") {
      try {
        data = JSON.parse(profileValue.replace(/^\uFEFF/, ""));
      } catch (error) {
        throw new Error("Não foi possível ler o perfil. O arquivo não é um JSON válido.");
      }
    }
    if (Array.isArray(data)) {
      return { entries: data.map(asProfileEntry), versionWarning: "" };
    }
    if (data && typeof data === "object" && Array.isArray(data.columns)) {
      var versionWarning = "";
      if (data.version != null && data.version !== 2) {
        versionWarning =
          "O perfil tem uma versão diferente da atual. Os campos reconhecidos foram aplicados.";
      }
      return { entries: data.columns.map(asProfileEntry), versionWarning: versionWarning };
    }
    throw new Error("Perfil inválido. O arquivo precisa ser um JSON com a lista de colunas.");
  }

  function labelOf(entry) {
    return entry.originalName || entry.name || "(sem nome)";
  }

  function disambiguate(columns) {
    var used = new Set();
    var renamed = [];
    var next = columns.map(function (column) {
      var name = column.name || column.originalName;
      if (!used.has(name)) {
        used.add(name);
        return Object.assign({}, column, { name: name });
      }
      var suffix = 2;
      var candidate = name + " (" + suffix + ")";
      while (used.has(candidate)) {
        suffix += 1;
        candidate = name + " (" + suffix + ")";
      }
      used.add(candidate);
      renamed.push(name + " → " + candidate);
      return Object.assign({}, column, { name: candidate });
    });
    return { columns: next, renamed: renamed };
  }

  function applyProfile(sourceColumns, profileValue) {
    if (!sourceColumns || !sourceColumns.length) {
      return { error: "Carregue uma planilha antes de aplicar o perfil." };
    }

    var parsed;
    try {
      parsed = parseProfile(profileValue);
    } catch (error) {
      return { error: error.message };
    }

    if (!parsed.entries.length) {
      return { error: "O perfil não contém colunas." };
    }

    var pool = sourceColumns.map(function (column) {
      return {
        index: column.index,
        originalName: column.originalName,
        name: column.originalName,
        hidden: false
      };
    });
    var sorted = parsed.entries.slice().sort(function (a, b) {
      return a.order - b.order;
    });
    var placements = [];
    var deferred = [];

    function take(predicate) {
      var index = pool.findIndex(predicate);
      if (index < 0) return null;
      return pool.splice(index, 1)[0];
    }

    sorted.forEach(function (entry) {
      var found = take(function (column) {
        return column.originalName === entry.originalName;
      });
      if (found) placements.push({ entry: entry, column: found });
      else deferred.push(entry);
    });

    var missing = [];
    deferred.forEach(function (entry) {
      var found = take(function (column) {
        return (
          column.originalName === entry.name ||
          column.name === entry.name ||
          column.name === entry.originalName
        );
      });
      if (found) placements.push({ entry: entry, column: found });
      else missing.push(labelOf(entry));
    });

    if (!placements.length) {
      return {
        columns: sourceColumns.map(function (column) {
          return Object.assign({}, column, { name: column.originalName, hidden: false });
        }),
        warnings: [
          "Nenhuma coluna do perfil corresponde a este arquivo. Nada foi alterado."
        ]
      };
    }

    placements.sort(function (a, b) {
      return a.entry.order - b.entry.order;
    });

    var ordered = placements.map(function (placement) {
      var nextName = sanitizeColumnName(placement.entry.name) || placement.column.originalName;
      return {
        index: placement.column.index,
        originalName: placement.column.originalName,
        name: nextName,
        hidden: Boolean(placement.entry.hidden)
      };
    });
    var extras = pool.map(function (column) {
      return Object.assign({}, column, { hidden: false });
    });
    var unique = disambiguate(ordered.concat(extras));
    var warnings = [];
    if (parsed.versionWarning) warnings.push(parsed.versionWarning);
    if (extras.length) {
      warnings.push(
        "Estas colunas não estavam no perfil e foram mantidas no final: " +
          extras.map(function (column) { return column.name; }).join(", ") +
          "."
      );
    }
    if (missing.length) {
      warnings.push(
        "Estas colunas do perfil não foram encontradas neste arquivo: " + missing.join(", ") + "."
      );
    }
    if (unique.renamed.length) {
      warnings.push("Nomes duplicados foram ajustados: " + unique.renamed.join(", ") + ".");
    }

    return { columns: unique.columns, warnings: warnings };
  }

  function serializeProfile(columns) {
    return {
      version: 2,
      generator: "gerenciador-de-colunas",
      columns: columns.map(function (column, order) {
        return {
          originalName: column.originalName,
          name: column.name,
          order: order,
          hidden: Boolean(column.hidden)
        };
      })
    };
  }

  function cloneColumns(columns) {
    return columns.map(function (column) {
      return {
        index: column.index,
        originalName: column.originalName,
        name: column.name,
        hidden: Boolean(column.hidden)
      };
    });
  }

  function moveColumns(columns, fromName, beforeName) {
    if (beforeName === fromName) return { columns: cloneColumns(columns) };
    var next = cloneColumns(columns);
    var fromIndex = next.findIndex(function (column) {
      return column.name === fromName && !column.hidden;
    });
    if (fromIndex < 0) return { error: "Selecione uma coluna válida para mover." };
    var item = next.splice(fromIndex, 1)[0];
    if (beforeName === FINAL_POSITION) {
      var insertAt = next.length;
      for (var i = next.length - 1; i >= 0; i -= 1) {
        if (!next[i].hidden) {
          insertAt = i + 1;
          break;
        }
      }
      next.splice(insertAt, 0, item);
      return { columns: next };
    }
    var toIndex = next.findIndex(function (column) {
      return column.name === beforeName && !column.hidden;
    });
    if (toIndex < 0) return { error: "Selecione a posição de destino." };
    next.splice(toIndex, 0, item);
    return { columns: next };
  }

  function renameColumn(columns, currentName, nextName) {
    var name = sanitizeColumnName(nextName);
    if (!currentName) return { error: "Selecione uma coluna para renomear." };
    if (!name) return { error: "Digite um novo nome para a coluna." };
    if (name.length > 200) return { error: "O nome da coluna pode ter no máximo 200 caracteres." };
    var current = columns.find(function (column) {
      return column.name === currentName;
    });
    if (!current) return { error: "Selecione uma coluna para renomear." };
    if (name === currentName) return { error: "Digite um nome diferente do atual." };
    var collision = columns.some(function (column) {
      return column !== current && column.name === name;
    });
    if (collision) return { error: 'Já existe uma coluna chamada "' + name + '".' };
    return {
      columns: columns.map(function (column) {
        if (column.name !== currentName) return Object.assign({}, column);
        return Object.assign({}, column, { name: name });
      })
    };
  }

  function setColumnHidden(columns, name, hidden) {
    var index = columns.findIndex(function (column) {
      return column.name === name;
    });
    if (index < 0) return { error: "Selecione uma coluna." };
    if (hidden) {
      var visibleAfter = columns.filter(function (column) {
        return column.name === name ? false : !column.hidden;
      }).length;
      if (!visibleAfter) {
        return { error: "Deixe pelo menos uma coluna visível para conseguir exportar." };
      }
    }
    return {
      columns: columns.map(function (column) {
        if (column.name !== name) return Object.assign({}, column);
        return Object.assign({}, column, { hidden: Boolean(hidden) });
      })
    };
  }

  function showAllColumns(columns) {
    return columns.map(function (column) {
      return Object.assign({}, column, { hidden: false });
    });
  }

  function restoreColumns(sourceColumns) {
    return sourceColumns.map(function (column) {
      return {
        index: column.index,
        originalName: column.originalName,
        name: column.originalName,
        hidden: false
      };
    });
  }

  function filterColumnNames(columns, query, includeFinal) {
    var visible = columns
      .filter(function (column) {
        return !column.hidden;
      })
      .map(function (column) {
        return column.name;
      });
    var q = String(query || "").trim().toLowerCase();
    var names = q
      ? visible.filter(function (name) {
          return name.toLowerCase().indexOf(q) !== -1;
        })
      : visible;
    var showFinal = Boolean(includeFinal) && (!q || "no final".indexOf(q) !== -1 || "final".indexOf(q) !== -1);
    return { names: names, includeFinal: showFinal };
  }

  function fileKind(name) {
    var lower = String(name || "").toLowerCase();
    if (lower.endsWith(".csv")) return "csv";
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "excel";
    return "";
  }

  function downloadName(originalName, extension) {
    var raw = String(originalName || "planilha");
    var base = raw.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "");
    var clean = base.replace(/[^\p{L}\p{N}._ -]+/gu, "").trim().slice(0, 80);
    return (clean || "planilha") + "-reorganizado." + extension;
  }

  function safeSheetName(name) {
    var clean = String(name || "Dados")
      .replace(/[:\\/?*[\]]/g, " ")
      .trim()
      .slice(0, 31);
    return clean || "Dados";
  }

  function formatCount(value) {
    return new Intl.NumberFormat("pt-BR").format(value);
  }

  function previewNote(rowCount, limit) {
    var shown = Math.min(rowCount, limit);
    if (rowCount > shown) {
      return (
        "A pré-visualização mostra " +
        formatCount(shown) +
        " de " +
        formatCount(rowCount) +
        " linhas. A exportação inclui o arquivo inteiro."
      );
    }
    if (rowCount === 0) return "Não há linhas de dados. A exportação leva apenas o cabeçalho.";
    return "Todas as linhas do arquivo estão na pré-visualização.";
  }

  function delimiterLabel(delimiter) {
    switch (delimiter) {
      case ",":
        return "vírgula";
      case ";":
        return "ponto e vírgula";
      case "\t":
        return "tabulação";
      case "|":
        return "barra vertical";
      default:
        return delimiter ? String(delimiter) : "não identificado";
    }
  }

  function fileTooLargeMessage(bytes, limit) {
    var mb = (bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    var limitMb = Math.round(limit / (1024 * 1024));
    return "Este arquivo tem " + mb + " MB. O limite no navegador é " + limitMb + " MB.";
  }

  function excelErrorMessage(error) {
    var raw = String((error && error.message) || "");
    if (/password|encrypted/i.test(raw)) {
      return "Este Excel parece protegido por senha. Exporte uma cópia sem senha e tente de novo.";
    }
    return "Não foi possível ler este Excel. O arquivo pode estar corrompido, incompleto ou em um formato não suportado.";
  }

  return {
    PREVIEW_LIMIT: PREVIEW_LIMIT,
    FINAL_POSITION: FINAL_POSITION,
    MAX_SPREADSHEET_BYTES: MAX_SPREADSHEET_BYTES,
    MAX_PROFILE_BYTES: MAX_PROFILE_BYTES,
    isBlank: isBlank,
    formatCell: formatCell,
    exportCell: exportCell,
    escapeCsvField: escapeCsvField,
    buildExportMatrix: buildExportMatrix,
    buildCsv: buildCsv,
    datasetFromMatrix: datasetFromMatrix,
    decodeCsvBuffer: decodeCsvBuffer,
    classifyPapaErrors: classifyPapaErrors,
    applyProfile: applyProfile,
    serializeProfile: serializeProfile,
    moveColumns: moveColumns,
    renameColumn: renameColumn,
    setColumnHidden: setColumnHidden,
    showAllColumns: showAllColumns,
    restoreColumns: restoreColumns,
    filterColumnNames: filterColumnNames,
    fileKind: fileKind,
    downloadName: downloadName,
    safeSheetName: safeSheetName,
    formatCount: formatCount,
    previewNote: previewNote,
    delimiterLabel: delimiterLabel,
    fileTooLargeMessage: fileTooLargeMessage,
    excelErrorMessage: excelErrorMessage
  };
});
