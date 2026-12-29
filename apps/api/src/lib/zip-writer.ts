import { open, unlink, type FileHandle } from 'node:fs/promises';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let index = 0; index < 256; index += 1) {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }

    table[index] = value >>> 0;
  }

  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;

  for (let index = 0; index < data.length; index += 1) {
    crc = (CRC_TABLE[(crc ^ (data[index] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2) & 0x1f) << 0);
  const day =
    (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);

  return { time, date: day };
}

interface ZipEntryRecord {
  nameBytes: Buffer;
  crc: number;
  size: number;
  offset: number;
}

const MAX_ZIP_ENTRIES = 65_535;

export class ZipFileWriter {
  private closed = false;

  private constructor(
    private readonly filePath: string,
    private readonly handle: FileHandle,
    private offset: number,
    private readonly entries: ZipEntryRecord[],
  ) {}

  static async create(filePath: string): Promise<ZipFileWriter> {
    const handle = await open(filePath, 'wx');
    return new ZipFileWriter(filePath, handle, 0, []);
  }

  private async writeBuffer(buffer: Buffer): Promise<void> {
    let written = 0;

    while (written < buffer.length) {
      const result = await this.handle.write(
        buffer,
        written,
        buffer.length - written,
        this.offset + written,
      );

      if (result.bytesWritten <= 0) {
        throw new Error('Gagal menulis file ZIP.');
      }

      written += result.bytesWritten;
    }

    this.offset += buffer.length;
  }

  async addFile(name: string, data: Buffer): Promise<void> {
    if (this.closed) {
      throw new Error('Writer ZIP sudah ditutup.');
    }

    if (this.entries.length >= MAX_ZIP_ENTRIES) {
      throw new Error('Jumlah file dalam ZIP melebihi batas 65.535 entri.');
    }

    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const timestamp = dosDateTime(new Date());
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(timestamp.time, 10);
    local.writeUInt16LE(timestamp.date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const entryOffset = this.offset;

    await this.writeBuffer(local);
    await this.writeBuffer(nameBytes);
    await this.writeBuffer(data);

    this.entries.push({
      nameBytes,
      crc,
      size: data.length,
      offset: entryOffset,
    });
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }

    const timestamp = dosDateTime(new Date());
    const centralParts = this.entries.map((entry) => {
      const central = Buffer.alloc(46 + entry.nameBytes.length);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(0x0800, 8);
      central.writeUInt16LE(0, 10);
      central.writeUInt16LE(timestamp.time, 12);
      central.writeUInt16LE(timestamp.date, 14);
      central.writeUInt32LE(entry.crc, 16);
      central.writeUInt32LE(entry.size, 20);
      central.writeUInt32LE(entry.size, 24);
      central.writeUInt16LE(entry.nameBytes.length, 28);
      central.writeUInt16LE(0, 30);
      central.writeUInt16LE(0, 32);
      central.writeUInt16LE(0, 34);
      central.writeUInt16LE(0, 36);
      central.writeUInt32LE(0, 38);
      central.writeUInt32LE(entry.offset, 42);
      entry.nameBytes.copy(central, 46);
      return central;
    });
    const centralDirectory = Buffer.concat(centralParts);
    const centralOffset = this.offset;
    await this.writeBuffer(centralDirectory);

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(this.entries.length, 8);
    eocd.writeUInt16LE(this.entries.length, 10);
    eocd.writeUInt32LE(centralDirectory.length, 12);
    eocd.writeUInt32LE(centralOffset, 16);
    eocd.writeUInt16LE(0, 20);
    await this.writeBuffer(eocd);

    this.closed = true;
    await this.handle.sync();
    await this.handle.close();
  }

  async abort(): Promise<void> {
    if (!this.closed) {
      this.closed = true;
      await this.handle.close().catch(() => undefined);
    }

    await unlink(this.filePath).catch(() => undefined);
  }
}
