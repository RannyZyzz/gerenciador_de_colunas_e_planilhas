import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const core = require(join(root, "js/core.js"));
const Papa = require(join(root, "vendor/papaparse-5.7.2.min.js"));
const XLSX = require(join(root, "vendor/xlsx-0.20.3.full.min.js"));

const PAPA_SHA256 = "d2009fd09efaec312e3174c4b6c91ea9b6bf7896cab171de79794d535cb1910a";
const XLSX_SHA256 = "cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41";

function col(index, name, extra = {}) {
  return {
    index,
    originalName: extra.originalName || name,
    name,
    hidden: Boolean(extra.hidden)
  };
}

test("bibliotecas vendidas estão nas versões fixadas", () => {
  const papaPath = join(root, "vendor/papaparse-5.7.2.min.js");
  const xlsxPath = join(root, "vendor/xlsx-0.20.3.full.min.js");
  const papa = readFileSync(papaPath);
  const xlsx = readFileSync(xlsxPath);
  assert.equal(createHash("sha256").update(papa).digest("hex"), PAPA_SHA256);
  assert.equal(createHash("sha256").update(xlsx).digest("hex"), XLSX_SHA256);
  assert.match(papa.toString("utf8").slice(0, 120), /v5\.7\.2/);
  assert.equal(XLSX.version, "0.20.3");
});

test("formatCell preserva 0 e false e não inventa texto para vazio", () => {
  assert.equal(core.formatCell(0), "0");
  assert.equal(core.formatCell(false), "false");
  assert.equal(core.formatCell(true), "true");
  assert.equal(core.formatCell(null), "");
  assert.equal(core.formatCell(undefined), "");
  assert.equal(core.formatCell("José"), "José");
  assert.equal(core.formatCell(new Date(2024, 0, 2)), "2024-01-02");
  assert.equal(core.formatCell(new Date(2024, 0, 2, 3, 4, 5)), "2024-01-02 03:04:05");
  assert.equal(core.exportCell(0), 0);
  assert.equal(core.exportCell(false), false);
  assert.equal(core.exportCell(null), "");
});

test("CSV escapa vírgula, aspas e quebra de linha e grava BOM e CRLF", () => {
  const columns = [
    col(0, "Nome, completo"),
    col(1, "Qtd"),
    col(2, "Ativo"),
    col(3, "Nota", { hidden: true })
  ];
  const rows = [
    ["José", 0, false, 'ele disse "oi"\nsegunda'],
    ["Maria", 1, true, "ok"]
  ];
  const csv = core.buildCsv(columns, rows);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(
    csv,
    '\uFEFF"Nome, completo",Qtd,Ativo\r\nJosé,0,false\r\nMaria,1,true\r\n'
  );
  assert.equal(csv.includes("motivoExtraido"), false);

  const quoted = core.buildCsv(
    [col(0, 'Ele disse "oi"'), col(1, "Nota")],
    [['ele disse "oi"\nsegunda, linha', " 0 "]]
  );
  assert.equal(
    quoted,
    '\uFEFF"Ele disse ""oi""",Nota\r\n"ele disse ""oi""\nsegunda, linha"," 0 "\r\n'
  );
});

test("dataset não cria motivoExtraido e preserva 0, false e colunas extras com dado", () => {
  const result = core.datasetFromMatrix([
    ["Nome", "Qtd", "Ativo", "Nota", null],
    ["Ana", 0, false, "motivo: atraso", null],
    [null, null, null, null, null],
    ["Bo", 2, true, "ok", "sobrou"]
  ]);
  assert.deepEqual(result.columns.map((column) => column.name), ["Nome", "Qtd", "Ativo", "Nota", "Coluna 5"]);
  assert.equal(result.rows[0][1], 0);
  assert.equal(result.rows[0][2], false);
  assert.equal(result.rows.length, 2);
  assert.equal(result.columns.some((column) => column.name === "motivoExtraido"), false);
  assert.match(result.warnings.join(" "), /Coluna 5/);
});

test("cabeçalhos duplicados são diferenciados e arquivo só com cabeçalho continua exportável", () => {
  const duplicated = core.datasetFromMatrix([
    ["Cidade", "Cidade", ""],
    ["Recife", "Olinda", "x"]
  ]);
  assert.deepEqual(duplicated.columns.map((column) => column.name), ["Cidade", "Cidade (2)", "Coluna 3"]);

  const headersOnly = core.datasetFromMatrix([["A", "B"]]);
  assert.equal(headersOnly.rows.length, 0);
  assert.equal(headersOnly.columns.length, 2);
  assert.match(headersOnly.warnings.join(" "), /nenhuma linha/);
  assert.equal(core.datasetFromMatrix([]).error.includes("vazio"), true);
});

test("decodifica UTF-8 com BOM e Windows-1252 sem corromper 0 e false", () => {
  const bom = Uint8Array.from([0xef, 0xbb, 0xbf, ...Buffer.from("Nome,Qtd\nAna,0", "utf8")]);
  const utf8 = core.decodeCsvBuffer(bom, "auto");
  assert.equal(utf8.encoding, "utf-8");
  assert.equal(utf8.text, "Nome,Qtd\nAna,0");

  const latin = Buffer.concat([
    Buffer.from("Nome;Qtd;Ativo\nJos", "ascii"),
    Buffer.from([0xe9]),
    Buffer.from(";0;false", "ascii")
  ]);
  const decoded = core.decodeCsvBuffer(latin, "auto");
  assert.equal(decoded.encoding, "windows-1252");
  assert.equal(decoded.text, "Nome;Qtd;Ativo\nJosé;0;false");
  const parsed = Papa.parse(decoded.text, { header: false, skipEmptyLines: "greedy" });
  assert.equal(parsed.meta.delimiter, ";");
  const dataset = core.datasetFromMatrix(parsed.data);
  assert.deepEqual(dataset.rows[0], ["José", "0", "false"]);

  assert.throws(() => core.decodeCsvBuffer(Uint8Array.from([0xe9]), "utf-8"), /UTF-8/);
});

test("o exemplo CSV real mantém acento, zero, false, vírgula e quebra de linha", () => {
  const text = readFileSync(join(root, "exemplos/clientes.csv"), "utf8");
  const parsed = Papa.parse(text, { header: false, skipEmptyLines: "greedy" });
  assert.equal(parsed.errors.length, 0);
  const dataset = core.datasetFromMatrix(parsed.data);
  assert.deepEqual(dataset.columns.map((column) => column.name), [
    "Nome, completo",
    "Idade",
    "Ativo",
    "Cidade",
    "Observação"
  ]);
  assert.equal(dataset.rows.length, 3);
  assert.equal(dataset.rows[0][0], "José");
  assert.equal(dataset.rows[0][1], "0");
  assert.equal(dataset.rows[0][2], "false");
  assert.match(dataset.rows[1][4], /linha 1\nlinha 2/);
  assert.equal(dataset.rows[2][4], "motivo: atraso");
  const csv = core.buildCsv(dataset.columns, dataset.rows);
  assert.match(csv, /^\uFEFF"Nome, completo"/);
  assert.match(csv, /José,0,false/);
});

test("perfil legado, colunas extras e arquivo já renomeado", () => {
  const source = [col(0, "Nome"), col(1, "Idade"), col(2, "Extra")];
  const legacy = [
    { old_name: "Idade", new_name: "anos", old_index: 1, new_index: 0 },
    { old_name: "Nome", new_name: "nome", old_index: 0, new_index: 1 },
    { old_name: "Sumiu", new_name: "sumiu", old_index: 2, new_index: 2 }
  ];
  const applied = core.applyProfile(source, legacy);
  assert.deepEqual(applied.columns.map((column) => column.name), ["anos", "nome", "Extra"]);
  assert.match(applied.warnings.join(" "), /Sumiu/);
  assert.match(applied.warnings.join(" "), /Extra/);

  const already = [col(0, "nome"), col(1, "anos"), col(2, "Pais")];
  const profile = {
    version: 2,
    columns: [
      { originalName: "Nome", name: "nome", order: 1, hidden: false },
      { originalName: "Idade", name: "anos", order: 0, hidden: false },
      { originalName: "Nota", name: "nota", order: 2, hidden: true }
    ]
  };
  const renamed = core.applyProfile(already, profile);
  assert.deepEqual(
    renamed.columns.map((column) => [column.name, column.hidden]),
    [
      ["anos", false],
      ["nome", false],
      ["Pais", false]
    ]
  );
  assert.match(renamed.warnings.join(" "), /Nota/);
  assert.match(renamed.warnings.join(" "), /Pais/);

  const both = core.applyProfile([col(0, "Nome"), col(1, "nome")], {
    version: 2,
    columns: [{ originalName: "Nome", name: "nome", order: 0, hidden: false }]
  });
  assert.deepEqual(both.columns.map((column) => column.name), ["nome", "nome (2)"]);

  assert.equal(core.applyProfile(source, { nope: true }).error.includes("Perfil inválido"), true);
  assert.equal(core.applyProfile([], "[]").error.includes("planilha"), true);
  assert.match(core.applyProfile(source, "{").error, /JSON válido/);
});

test("mover, renomear, ocultar e restaurar não alteram o índice dos dados", () => {
  const columns = [col(0, "A"), col(1, "B"), col(2, "C")];
  const moved = core.moveColumns(columns, "C", "A");
  assert.deepEqual(moved.columns.map((column) => column.name), ["C", "A", "B"]);
  assert.deepEqual(moved.columns.map((column) => column.index), [2, 0, 1]);
  const end = core.moveColumns(columns, "A", core.FINAL_POSITION);
  assert.deepEqual(end.columns.map((column) => column.name), ["B", "C", "A"]);
  assert.equal(core.moveColumns(columns, "A", "A").columns[0].name, "A");

  const renamed = core.renameColumn(columns, "B", "Idade");
  assert.equal(renamed.columns[1].name, "Idade");
  assert.equal(renamed.columns[1].originalName, "B");
  assert.match(core.renameColumn(columns, "B", "A").error, /Já existe/);
  assert.equal(core.renameColumn(columns, "B", "0").columns[1].name, "0");

  const hidden = core.setColumnHidden(columns, "B", true);
  assert.equal(hidden.columns[1].hidden, true);
  assert.equal(core.buildExportMatrix(hidden.columns, [[10, 0, false]])[0].includes("B"), false);
  assert.deepEqual(core.buildExportMatrix(hidden.columns, [[10, 0, false]])[1], [10, false]);
  assert.match(core.setColumnHidden(hidden.columns.map((column, index) => ({ ...column, hidden: index !== 2 })), "C", true).error, /pelo menos uma/);

  const restored = core.restoreColumns([
    { index: 1, originalName: "B", name: "Idade", hidden: true },
    { index: 0, originalName: "A", name: "A", hidden: false }
  ]);
  assert.deepEqual(restored.map((column) => [column.name, column.hidden]), [
    ["B", false],
    ["A", false]
  ]);
});

test("Excel de ida e volta preserva número 0, booleano false e cabeçalho com vírgula", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Nome, completo", "Qtd", "Ativo", "Nota"],
    ["José", 0, false, "motivo: atraso"],
    [null, null, null, null],
    ["Maria", 2, true, "ok"]
  ]);
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: false
  });
  const dataset = core.datasetFromMatrix(matrix);
  assert.equal(dataset.rows[0][1], 0);
  assert.equal(dataset.rows[0][2], false);
  assert.equal(dataset.columns.some((column) => column.name === "motivoExtraido"), false);

  const exported = core.buildExportMatrix(dataset.columns, dataset.rows);
  const outSheet = XLSX.utils.aoa_to_sheet(exported);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, outSheet, core.safeSheetName("Clientes:aba"));
  assert.equal(book.SheetNames[0], "Clientes aba");
  const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  const again = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const back = XLSX.utils.sheet_to_json(again.Sheets[again.SheetNames[0]], {
    header: 1,
    raw: true,
    defval: null
  });
  assert.equal(back[0][0], "Nome, completo");
  assert.equal(back[1][1], 0);
  assert.equal(back[1][2], false);
  assert.equal(back[1][0], "José");
});

test("erros de CSV, nomes de arquivo e contagem da pré-visualização", () => {
  assert.match(core.classifyPapaErrors([{ code: "MissingQuotes" }]).fatal, /aspas/);
  assert.match(core.classifyPapaErrors([{ code: "UndetectableDelimiter" }]).fatal, /separador/);
  assert.match(
    core.classifyPapaErrors([{ code: "UndetectableDelimiter" }, { code: "InvalidQuotes" }]).fatal,
    /aspas/
  );
  assert.equal(core.classifyPapaErrors([{ code: "TooFewFields" }]).warnings.length, 1);
  assert.equal(core.fileKind("Relatório.CSV"), "csv");
  assert.equal(core.fileKind("pasta/dados.xlsx"), "excel");
  assert.equal(core.fileKind("notas.pdf"), "");
  assert.equal(core.downloadName("../../etc/passwd.csv", "csv"), "passwd-reorganizado.csv");
  assert.equal(core.downloadName("Relatório final.xlsx", "csv"), "Relatório final-reorganizado.csv");
  assert.match(core.previewNote(1240, 100), /100 de 1\.240/);
  assert.match(core.previewNote(0, 100), /cabeçalho/);
  assert.match(core.fileTooLargeMessage(40 * 1024 * 1024, core.MAX_SPREADSHEET_BYTES), /32 MB/);
});
