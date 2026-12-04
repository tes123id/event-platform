import ExcelJS from 'exceljs';

export interface ExportColumn<Row> {
  header: string;
  key: string;
  width?: number;
  value: (row: Row) => string | number | null;
}

function escapeCsv(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  if (/["\n\r,;]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function buildCsv<Row>(columns: ExportColumn<Row>[], rows: Row[]): Buffer {
  const lines = [
    columns.map((column) => escapeCsv(column.header)).join(','),
    ...rows.map((row) => columns.map((column) => escapeCsv(column.value(row))).join(',')),
  ];

  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}

export async function buildXlsx<Row>(
  sheetName: string,
  columns: ExportColumn<Row>[],
  rows: Row[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName);
  worksheet.columns = columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width ?? 22,
  }));

  for (const row of rows) {
    const values: Record<string, string | number | null> = {};
    for (const column of columns) {
      values[column.key] = column.value(row);
    }
    worksheet.addRow(values);
  }

  worksheet.getRow(1).font = { bold: true };
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function exportFilename(base: string, format: 'csv' | 'xlsx'): string {
  const safe = base
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${safe || 'report'}.${format}`;
}
