import type { InvitationCardData } from '@event-platform/shared';

const DEFAULT_ACCENT = '#4f46e5';
const DEFAULT_PANEL = '#ffffff';
const DEFAULT_TEXT = '#0f172a';

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function hexToRgba(hex: string, alpha: number, fallback = DEFAULT_TEXT): string {
  const normalized = isHexColor(hex) ? hex.slice(1) : fallback.slice(1);
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat gambar.'));
    image.src = source;
  });
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
    }

    if (lines.length === maxLines) {
      break;
    }

    current = word;
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines) {
    const consumed = lines.join(' ');
    if (consumed.length < text.length) {
      let last = lines[maxLines - 1] ?? '';
      while (last.length > 0 && context.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = `${last}…`;
    }
  }

  return lines;
}

export async function renderInvitationCard(data: InvitationCardData): Promise<string> {
  const [template, qr] = await Promise.all([
    loadImage(data.templateUrl),
    loadImage(data.qrImageDataUrl),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = template.naturalWidth || template.width;
  canvas.height = template.naturalHeight || template.height;
  const context = canvas.getContext('2d');

  if (!context || canvas.width === 0 || canvas.height === 0) {
    throw new Error('Gagal menyiapkan kanvas kartu.');
  }

  if (canvas.width > 8000 || canvas.height > 8000 || canvas.width * canvas.height > 40_000_000) {
    throw new Error('Dimensi template terlalu besar. Gunakan gambar maksimal 8000 piksel.');
  }

  const accentColor = isHexColor(data.accentColor) ? data.accentColor : DEFAULT_ACCENT;
  const panelColor = isHexColor(data.panelColor) ? data.panelColor : DEFAULT_PANEL;
  const textColor = isHexColor(data.textColor) ? data.textColor : DEFAULT_TEXT;
  const heading = data.heading?.trim() || 'KARTU UNDANGAN';
  const panelAtTop = data.panelPosition === 'top';
  const qrAtLeft = data.qrPosition === 'left';

  const width = canvas.width;
  const height = canvas.height;
  const margin = Math.round(width * 0.035);
  const panelHeight = Math.round(height * (data.orientation === 'portrait' ? 0.32 : 0.4));
  const panelX = margin;
  const panelY = panelAtTop ? margin : height - panelHeight - margin;
  const panelWidth = width - margin * 2;
  const inner = Math.round(panelHeight * 0.09);
  const qrBoxSize = Math.round(Math.min(panelHeight - inner * 2, width * 0.17));
  const qrBoxX = qrAtLeft ? panelX + inner : panelX + panelWidth - inner - qrBoxSize;
  const qrBoxY = panelY + (panelHeight - qrBoxSize) / 2;
  const textX = qrAtLeft ? qrBoxX + qrBoxSize + inner : panelX + inner;
  const textWidth = qrAtLeft ? panelX + panelWidth - inner - textX : qrBoxX - inner - textX;
  const baseSize = Math.max(12, Math.round(width / 42));

  context.drawImage(template, 0, 0, width, height);

  roundedRect(context, panelX, panelY, panelWidth, panelHeight, Math.round(baseSize * 0.8));
  context.fillStyle = hexToRgba(panelColor, 0.94, DEFAULT_PANEL);
  context.fill();
  context.strokeStyle = hexToRgba(textColor, 0.1);
  context.lineWidth = Math.max(1, Math.round(width * 0.0015));
  context.stroke();

  context.fillStyle = accentColor;
  context.font = `700 ${Math.round(baseSize * 0.62)}px Arial, sans-serif`;
  context.fillText(heading, textX, panelY + inner + baseSize * 0.55);

  let textY = panelY + inner + baseSize * 2.05;
  context.fillStyle = textColor;
  context.font = `700 ${Math.round(baseSize * 1.2)}px Arial, sans-serif`;

  const nameLines = wrapText(context, data.participantName, textWidth, 2);
  for (const line of nameLines) {
    context.fillText(line, textX, textY);
    textY += Math.round(baseSize * 1.28);
  }

  context.fillStyle = hexToRgba(textColor, 0.82);
  context.font = `600 ${Math.round(baseSize * 0.78)}px Arial, sans-serif`;
  const eventLines = wrapText(context, data.eventName, textWidth, 2);
  for (const line of eventLines) {
    context.fillText(line, textX, textY);
    textY += Math.round(baseSize * 0.95);
  }

  const dateText = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: data.timezone,
  }).format(new Date(data.eventStartsAt));
  const metaLines = [dateText, data.location, `No. registrasi: ${data.registrationNumber}`].filter(
    Boolean,
  );

  context.fillStyle = hexToRgba(textColor, 0.68);
  context.font = `400 ${Math.round(baseSize * 0.68)}px Arial, sans-serif`;

  for (const line of metaLines) {
    const wrapped = wrapText(context, line, textWidth, 2);
    for (const part of wrapped) {
      if (textY > panelY + panelHeight - inner * 0.4) {
        break;
      }
      context.fillText(part, textX, textY);
      textY += Math.round(baseSize * 0.86);
    }
  }

  context.fillStyle = '#ffffff';
  roundedRect(context, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, Math.round(baseSize * 0.6));
  context.fill();
  context.strokeStyle = hexToRgba(textColor, 0.14);
  context.stroke();

  const qrInset = Math.round(qrBoxSize * 0.09);
  context.drawImage(
    qr,
    qrBoxX + qrInset,
    qrBoxY + qrInset,
    qrBoxSize - qrInset * 2,
    qrBoxSize - qrInset * 2,
  );

  return canvas.toDataURL('image/png');
}
