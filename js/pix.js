(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.PixApoio = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PIX_KEY = "1f19360f-b759-45f4-b6b6-bead3507327c";
  var MERCHANT_NAME = "RANNIER REIS";
  var MERCHANT_CITY = "BRASIL";
  var GUI = "br.gov.bcb.pix";

  function emv(id, value) {
    var text = String(value);
    if (!/^\d{2}$/.test(id)) throw new Error("ID EMV inválido.");
    if (text.length > 99) throw new Error("Campo EMV " + id + " passou de 99 caracteres.");
    return id + String(text.length).padStart(2, "0") + text;
  }

  // CRC-16/CCITT-FALSE: polinômio 0x1021, inicial 0xFFFF, sem reflexão e sem xor final.
  function crc16Ccitt(value) {
    var crc = 0xffff;
    var text = String(value);
    for (var i = 0; i < text.length; i++) {
      crc ^= text.charCodeAt(i) << 8;
      for (var bit = 0; bit < 8; bit++) {
        if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xffff;
        else crc = (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function buildPixPayload() {
    var account = emv("00", GUI) + emv("01", PIX_KEY);
    var body = [
      emv("00", "01"),
      emv("26", account),
      emv("52", "0000"),
      emv("53", "986"),
      emv("58", "BR"),
      emv("59", MERCHANT_NAME),
      emv("60", MERCHANT_CITY),
      emv("62", emv("05", "***"))
    ].join("") + "6304";
    return body + crc16Ccitt(body);
  }

  return {
    PIX_KEY: PIX_KEY,
    MERCHANT_NAME: MERCHANT_NAME,
    MERCHANT_CITY: MERCHANT_CITY,
    crc16Ccitt: crc16Ccitt,
    buildPixPayload: buildPixPayload
  };
});
