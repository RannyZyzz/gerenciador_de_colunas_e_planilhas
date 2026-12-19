import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { once } from "node:events";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const XLSX = require(join(root, "vendor/xlsx-0.20.3.full.min.js"));

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  chromium = null;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'sha256-9JwJZVQdyP9nrWgjMmlV1NO7AKrI705jjJc/o6UfK0I='",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'"
].join("; ");

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
};

let server;
let base;
let browser;

if (!chromium) {
  test("interface no navegador", { skip: "playwright não instalado" }, () => {});
} else {
  before(async () => {
    server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        let pathname = decodeURIComponent(url.pathname).replace(/^\/+/, "");
        if (!pathname || pathname.endsWith("/")) pathname += "index.html";
        const filePath = normalize(join(root, pathname));
        const rootPrefix = root.endsWith(sep) ? root : root + sep;
        if (filePath !== root.replace(/\/$/, "") && !filePath.startsWith(rootPrefix)) {
          res.writeHead(403);
          res.end();
          return;
        }
        const data = await readFile(filePath);
        res.writeHead(200, {
          "content-type": types[extname(filePath)] || "application/octet-stream",
          "content-security-policy": CSP,
          "x-content-type-options": "nosniff"
        });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("not found");
      }
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch();
  });

  after(async () => {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  });

  async function openPage(width = 1280, height = 800) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (/favicon\.ico/i.test(text)) return;
      errors.push(text);
    });
    page.on("dialog", async (dialog) => {
      errors.push(`dialog:${dialog.message()}`);
      await dialog.dismiss();
    });
    await page.goto(base + "/");
    await page.waitForSelector("#arquivo");
    return { page, errors };
  }

  async function loadAndWait(page, filePath) {
    const before = Number((await page.getAttribute("#ferramenta", "data-notices")) || "0");
    await page.setInputFiles("#arquivo", filePath);
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const current = Number((await page.getAttribute("#ferramenta", "data-notices")) || "0");
      const busy = await page.getAttribute("#ferramenta", "aria-busy");
      if (current > before && busy !== "true") return;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error("A leitura do arquivo não terminou.");
  }

  async function waitForText(page, selector, pattern) {
    const deadline = Date.now() + 8000;
    let text = "";
    while (Date.now() < deadline) {
      text = await page.locator(selector).first().innerText();
      if (pattern.test(text)) return text;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error(`Texto não encontrado em ${selector}: ${text}`);
  }

  async function downloadBuffer(page, selector) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click(selector)
    ]);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return { filename: download.suggestedFilename(), buffer: Buffer.concat(chunks) };
  }

  test("a página inicial explica a ferramenta e não usa alert", async () => {
    const { page, errors } = await openPage();
    assert.match(await page.title(), /Gerenciador de Colunas/);
    assert.match(await page.locator("h1").innerText(), /Gerenciador de Colunas/);
    assert.match(await page.locator("#rotulo-arquivo").innerText(), /Planilha/);
    assert.match(await page.locator(".file-button").innerText(), /Escolher arquivo/);
    assert.match(await page.locator("#privacidade").innerText(), /não recebe a planilha/);
    assert.match(await page.locator("#faq").innerText(), /pré-visualização/);
    assert.equal(await page.locator("#tabela").isHidden(), true);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("CSV com acento, zero, false, vírgula e quebra de linha", async () => {
    const { page, errors } = await openPage();
    await loadAndWait(page, join(root, "exemplos/clientes.csv"));
    assert.equal(await page.locator("#stat-linhas").innerText(), "3");
    assert.equal(await page.locator("#stat-preview").innerText(), "3");
    const headers = await page.locator("#tabela th").allTextContents();
    assert.deepEqual(headers, ["Nome, completo", "Idade", "Ativo", "Cidade", "Observação"]);
    assert.equal(headers.includes("motivoExtraido"), false);
    const first = await page.locator("#tabela tbody tr").first().locator("td").allTextContents();
    assert.deepEqual(first, ["José", "0", "false", "São Paulo", 'ele disse "olá", e continuou']);
    const secondNote = await page.locator("#tabela tbody tr").nth(1).locator("td").nth(4).innerText();
    assert.match(secondNote, /linha 1/);
    assert.match(secondNote, /linha 2/);

    const csvDownload = await downloadBuffer(page, "#salvar-csv");
    assert.match(csvDownload.filename, /clientes-reorganizado\.csv$/);
    assert.equal(csvDownload.buffer[0], 0xef);
    assert.equal(csvDownload.buffer[1], 0xbb);
    assert.equal(csvDownload.buffer[2], 0xbf);
    const csv = csvDownload.buffer.toString("utf8");
    assert.match(csv, /^\uFEFF"Nome, completo",Idade,Ativo,Cidade,Observação\r\n/);
    assert.match(csv, /José,0,false,São Paulo/);
    assert.match(csv, /"ele disse ""olá"", e continuou"/);
    assert.match(csv, /"linha 1\nlinha 2"/);

    await page.selectOption("#coluna-renomear", "Nome, completo");
    await page.fill("#novo-nome", "nome");
    await page.click("#renomear");
    await page.selectOption("#coluna-origem", "Cidade");
    await page.selectOption("#coluna-destino", "Idade");
    await page.click("#mover");
    await page.selectOption("#coluna-ocultar", "Observação");
    await page.click("#ocultar");
    assert.deepEqual(await page.locator("#tabela th").allTextContents(), ["nome", "Cidade", "Idade", "Ativo"]);
    assert.match(await page.locator("#lista-ocultas").innerText(), /Mostrar Observação/);
    assert.equal(await page.locator("#stat-ocultas").innerText(), "1");

    await page.click("#ajustar-largura");
    const width = await page.locator("#tabela th").first().evaluate((element) => element.style.width);
    assert.match(width, /^\d+px$/);

    const profile = await downloadBuffer(page, "#salvar-perfil");
    const parsedProfile = JSON.parse(profile.buffer.toString("utf8"));
    assert.equal(parsedProfile.version, 2);
    assert.equal(parsedProfile.columns.some((column) => column.originalName === "Nome, completo" && column.name === "nome"), true);
    assert.equal(parsedProfile.columns.find((column) => column.originalName === "Observação").hidden, true);

    const dir = await mkdtemp(join(tmpdir(), "perfil-"));
    const profilePath = join(dir, "perfil.json");
    const secondPath = join(dir, "ja-renomeado.csv");
    await writeFile(profilePath, profile.buffer);
    await writeFile(secondPath, "nome,Idade,Ativo,Cidade,Pais\nAna,0,false,Olinda,Brasil\n", "utf8");

    await page.goto(base + "/");
    await loadAndWait(page, secondPath);
    await page.setInputFiles("#arquivo-perfil", profilePath);
    await waitForText(page, "#aviso-texto", /Perfil aplicado/);
    assert.deepEqual(await page.locator("#tabela th").allTextContents(), ["nome", "Cidade", "Idade", "Ativo", "Pais"]);
    const aviso = await page.locator("#aviso-texto").innerText();
    assert.match(aviso, /Observação/);
    assert.match(aviso, /Pais/);
    assert.equal(await page.locator("#tabela img").count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("Excel com várias abas preserva 0 e false e não injeta motivoExtraido", async () => {
    const dir = await mkdtemp(join(tmpdir(), "xlsx-"));
    const filePath = join(dir, "abas.xlsx");
    const book = XLSX.utils.book_new();
    const clientes = XLSX.utils.aoa_to_sheet([
      ["Nome, completo", "Qtd", "Ativo"],
      ["José", 0, false],
      ["motivo: atraso", 3, true]
    ]);
    const estoque = XLSX.utils.aoa_to_sheet([
      ["Produto", "Estoque"],
      ["Lápis", 0]
    ]);
    XLSX.utils.book_append_sheet(book, clientes, "Clientes");
    XLSX.utils.book_append_sheet(book, estoque, "Estoque");
    XLSX.utils.book_append_sheet(book, {}, "Vazia");
    await writeFile(filePath, XLSX.write(book, { type: "buffer", bookType: "xlsx" }));

    const { page, errors } = await openPage();
    await loadAndWait(page, filePath);
    await page.waitForSelector("#campo-aba:not([hidden])");
    assert.deepEqual(await page.locator("#tabela th").allTextContents(), ["Nome, completo", "Qtd", "Ativo"]);
    const cells = await page.locator("#tabela tbody tr").first().locator("td").allTextContents();
    assert.deepEqual(cells, ["José", "0", "false"]);
    assert.equal((await page.locator("#tabela th").allTextContents()).includes("motivoExtraido"), false);

    const excel = await downloadBuffer(page, "#salvar-excel");
    const again = XLSX.read(excel.buffer, { type: "buffer", cellDates: true });
    const back = XLSX.utils.sheet_to_json(again.Sheets[again.SheetNames[0]], {
      header: 1,
      raw: true,
      defval: null
    });
    assert.equal(back[1][1], 0);
    assert.equal(back[1][2], false);

    await page.selectOption("#aba", "Estoque");
    await waitForText(page, "#tabela th", /^Produto$/);
    assert.equal(await page.locator("#tabela tbody td").nth(1).innerText(), "0");

    await page.selectOption("#aba", "Vazia");
    await waitForText(page, "#aviso-texto", /não tem dados utilizáveis/);
    assert.equal(await page.locator("#tabela").isHidden(), true);

    await page.selectOption("#aba", "Clientes");
    await waitForText(page, "#stat-linhas", /^2$/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("arquivos vazio, malformado e com HTML não disparam alert nem innerHTML", async () => {
    const { page, errors } = await openPage();
    const dir = await mkdtemp(join(tmpdir(), "ruins-"));
    const emptyPath = join(dir, "vazio.csv");
    const blankPath = join(dir, "branco.csv");
    await writeFile(emptyPath, "");
    await writeFile(blankPath, " \n \n", "utf8");

    await loadAndWait(page, emptyPath);
    assert.match(await page.locator("#aviso-texto").innerText(), /vazio/);
    assert.equal(await page.locator("#tabela").isHidden(), true);

    await loadAndWait(page, blankPath);
    assert.match(await page.locator("#aviso-texto").innerText(), /vazio/);

    await loadAndWait(page, join(root, "tests/fixtures/malformado.csv"));
    assert.match(await page.locator("#aviso-texto").innerText(), /aspas/);

    await writeFile(join(dir, "notas.pdf"), "nao é planilha", "utf8");
    await loadAndWait(page, join(dir, "notas.pdf"));
    assert.match(await page.locator("#aviso-texto").innerText(), /Formato não suportado/);

    const fakeXlsx = join(dir, "quebrado.xlsx");
    await writeFile(fakeXlsx, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]));
    await loadAndWait(page, fakeXlsx);
    assert.match(await page.locator("#aviso-texto").innerText(), /Não foi possível ler este Excel/);

    await loadAndWait(page, join(root, "tests/fixtures/xss.csv"));
    const attack = await page.locator("#tabela tbody td").first().innerText();
    assert.equal(attack, '<img src=x onerror=alert(1)>');
    assert.equal(await page.locator("#tabela img").count(), 0);
    assert.equal(await page.locator("#tabela tbody td").nth(1).innerText(), "0");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("a página cabe na largura de um celular", async () => {
    const { page, errors } = await openPage(390, 844);
    await loadAndWait(page, join(root, "exemplos/clientes.csv"));
    const viewport = page.viewportSize();
    for (const selector of [".site-header", ".filebar", ".workspace", ".preview"]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, selector);
      assert.ok(box.width <= viewport.width + 1, selector);
    }
    assert.equal(await page.locator(".file-button").isVisible(), true);
    assert.equal(await page.locator("#stat-linhas").isVisible(), true);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: "/tmp/ui-mobile.png", fullPage: true });
    await page.close();
  });

  test("captura a área de trabalho no desktop", async () => {
    const { page, errors } = await openPage();
    await loadAndWait(page, join(root, "exemplos/clientes.csv"));
    await page.screenshot({ path: "/tmp/ui-desktop.png", fullPage: false });
    await page.locator(".preview").screenshot({ path: "/tmp/ui-preview.png" });
    await page.locator("#faq").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "/tmp/ui-faq.png", fullPage: false });
    assert.deepEqual(errors, []);
    await page.close();
  });
}
