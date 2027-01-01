import { crc32, deflateRawSync } from "node:zlib";

export const HEADER = "DataReferencia;CodigoInstrumento;AcaoAtualizacao;PrecoNegocio;QuantidadeNegociada;HoraFechamento;CodigoIdentificadorNegocio;TipoSessaoPregao;DataNegocio;CodigoParticipanteComprador;CodigoParticipanteVendedor";

/** One trade as B3 writes it; `time` as HHMMSSmmm. */
export const trade = (time: string, price: string, n: number, id: number, { action = 0, symbol = "WING27", date = "2026-12-22", buyer = 3, seller = 3 } = {}) =>
  `${date};${symbol};${action};${price};${n};${time};${id};1;${date};${buyer};${seller}`;

/** The ZIP64 container B3 uses: sizes only in the extra field. */
export function tradesZip(lines: string[], { crc }: { crc?: number } = {}): Buffer {
  const text = Buffer.from([HEADER, ...lines].join("\n") + (lines.length ? "\n" : ""));
  const data = deflateRawSync(text);
  const name = Buffer.from("negocios.txt");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(0x0808, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(name.length, 26);
  const extra = Buffer.alloc(20);
  extra.writeUInt16LE(1, 0);
  extra.writeUInt16LE(16, 2);
  extra.writeBigUInt64LE(BigInt(text.length), 4);
  extra.writeBigUInt64LE(BigInt(data.length), 12);
  const dir = Buffer.alloc(46);
  dir.writeUInt32LE(0x02014b50, 0);
  dir.writeUInt16LE(0x0808, 8);
  dir.writeUInt16LE(8, 10);
  dir.writeUInt32LE(crc ?? crc32(text), 16);
  dir.writeUInt32LE(0xffffffff, 20);
  dir.writeUInt32LE(0xffffffff, 24);
  dir.writeUInt16LE(name.length, 28);
  dir.writeUInt16LE(extra.length, 30);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length + extra.length, 12);
  end.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([local, name, data, dir, name, extra, end]);
}
