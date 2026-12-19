import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pix = require(join(root, "js/pix.js"));

const PAGES_URL = "https://rannyzyzz.github.io/gerenciador_de_colunas_e_planilhas/";
const LEGACY_HOST = "ranny" + "zzz";

function crc16Ccitt(value) {
  let crc = 0xffff;
  for (let i = 0; i < value.length; i++) {
    crc ^= value.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xffff;
      else crc = (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function parseTlv(payload) {
  const fields = [];
  let offset = 0;
  while (offset < payload.length) {
    const id = payload.slice(offset, offset + 2);
    const length = Number(payload.slice(offset + 2, offset + 4));
    const value = payload.slice(offset + 4, offset + 4 + length);
    assert.match(id, /^\d{2}$/);
    assert.equal(Number.isInteger(length), true);
    assert.equal(value.length, length, "comprimento do campo " + id);
    fields.push({ id, value });
    offset += 4 + length;
  }
  assert.equal(offset, payload.length);
  return fields;
}

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    if (name === ".git" || name === "node_modules") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

test("CRC16-CCITT confere com o vetor conhecido", () => {
  assert.equal(crc16Ccitt("123456789"), "29B1");
  assert.equal(pix.crc16Ccitt("123456789"), "29B1");
});

test("BR Code Pix tem valor livre, sem campo 54, e CRC válido", () => {
  const payload = pix.buildPixPayload();
  assert.match(payload, /^[\x20-\x7E]+$/);
  assert.equal(payload.startsWith("000201"), true);
  assert.equal(payload.includes("0014br.gov.bcb.pix"), true);
  assert.equal(payload.includes("0136" + pix.PIX_KEY), true);
  assert.equal(payload.includes("52040000"), true);
  assert.equal(payload.includes("53039865802BR"), true);
  assert.equal(payload.includes("5912RANNIER REIS"), true);
  assert.equal(payload.includes("6006BRASIL"), true);
  assert.equal(payload.includes("62070503***"), true);
  assert.equal(payload.slice(-8, -4), "6304");
  assert.match(payload.slice(-4), /^[0-9A-F]{4}$/);
  assert.equal(payload.slice(-4), crc16Ccitt(payload.slice(0, -4)));

  const fields = parseTlv(payload);
  assert.deepEqual(fields.map((field) => field.id), ["00", "26", "52", "53", "58", "59", "60", "62", "63"]);
  assert.equal(fields.some((field) => field.id === "54"), false);
  assert.equal(fields[0].value, "01");
  assert.deepEqual(parseTlv(fields.find((field) => field.id === "26").value), [
    { id: "00", value: "br.gov.bcb.pix" },
    { id: "01", value: "1f19360f-b759-45f4-b6b6-bead3507327c" }
  ]);
  assert.equal(fields.find((field) => field.id === "52").value, "0000");
  assert.equal(fields.find((field) => field.id === "53").value, "986");
  assert.equal(fields.find((field) => field.id === "58").value, "BR");
  assert.equal(fields.find((field) => field.id === "59").value, "RANNIER REIS");
  assert.equal(fields.find((field) => field.id === "60").value, "BRASIL");
  assert.deepEqual(parseTlv(fields.find((field) => field.id === "62").value), [
    { id: "05", value: "***" }
  ]);
  assert.equal(pix.PIX_KEY, "1f19360f-b759-45f4-b6b6-bead3507327c");
  assert.equal(pix.MERCHANT_NAME, "RANNIER REIS");
  assert.equal(pix.MERCHANT_CITY, "BRASIL");
});

test("a página embute o mesmo BR Code, o QR local e a mensagem de apoio", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const payload = pix.buildPixPayload();
  const copia = html.match(/<code id="pix-copia"[^>]*>([^<]+)<\/code>/);
  const chave = html.match(/<code id="pix-chave"[^>]*>([^<]+)<\/code>/);
  assert.ok(copia, "bloco do Pix Copia e Cola");
  assert.equal(copia[1], payload);
  assert.ok(chave, "bloco da chave aleatória");
  assert.equal(chave[1], pix.PIX_KEY);
  assert.equal(html.includes('role="dialog"'), true);
  assert.equal(html.includes('aria-modal="true"'), true);
  assert.equal(
    html.includes("Esta ferramenta é 100% gratuita, sem anúncios e roda inteiramente no seu navegador. Se ela economizou seu tempo, você pode apoiar o projeto com qualquer valor via Pix:"),
    true
  );
  assert.equal(html.includes(">Copiar Pix Copia e Cola<"), true);
  assert.equal(html.includes(">Copiar chave aleatória<"), true);

  const svgStart = html.indexOf('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 57 57"');
  const svgEnd = html.indexOf("</svg>", svgStart);
  assert.ok(svgStart > -1 && svgEnd > svgStart);
  const svg = html.slice(svgStart, svgEnd + 6);
  assert.deepEqual(svg.match(/https?:\/\/[^"'\s<]*/g), ["http://www.w3.org/2000/svg"]);
  assert.equal(svg.includes("<image"), false);
  assert.equal(svg.includes('fill="#ffffff"'), true);
  assert.equal(svg.includes('fill="#000000"'), true);
  assert.equal((svg.match(/M\d+ \d+h1v1h-1z/g) || []).length, 1192);
});

test("as URLs do GitHub Pages usam rannyzyzz", () => {
  const expected = {
    "index.html": 3,
    "sitemap.xml": 1,
    "robots.txt": 1,
    "README.md": 1
  };
  for (const [file, count] of Object.entries(expected)) {
    const text = readFileSync(join(root, file), "utf8");
    const found = text.split(PAGES_URL).length - 1;
    assert.equal(found, count, file);
  }
});

test("não resta a URL antiga do GitHub Pages no repositório", () => {
  const needle = Buffer.from(LEGACY_HOST);
  const offenders = walk(root).filter((path) => readFileSync(path).includes(needle));
  assert.deepEqual(offenders.map((path) => relative(root, path)), []);
});
