import type { InvitationCardData } from './invitation-cards';
import type { TicketCardData } from './ticket-cards';

export const TICKET_CARD_WIDTH = 1080;
export const TICKET_CARD_HEIGHT = 1600;

const DEFAULT_TICKET_ACCENT = '#4f46e5';
const DEFAULT_INVITATION_ACCENT = '#4f46e5';
const DEFAULT_INVITATION_PANEL = '#ffffff';
const DEFAULT_INVITATION_TEXT = '#0f172a';

export interface CardCanvasGradient {
  addColorStop(offset: number, color: string): void;
}

export interface CardCanvasImage {
  width: number;
  height: number;
  naturalWidth?: number;
  naturalHeight?: number;
}

export type CardTextAlign = 'left' | 'right' | 'center' | 'start' | 'end';
export type CardTextBaseline =
  'top' | 'hanging' | 'middle' | 'alphabetic' | 'ideographic' | 'bottom';

export interface CardRenderContext {
  fillStyle: string | CardCanvasGradient;
  strokeStyle: string | CardCanvasGradient;
  lineWidth: number;
  font: string;
  textAlign: CardTextAlign;
  textBaseline: CardTextBaseline;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
  imageSmoothingEnabled: boolean;
  fillRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  closePath(): void;
  fill(): void;
  stroke(): void;
  save(): void;
  restore(): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CardCanvasGradient;
  drawImage(image: CardCanvasImage, dx: number, dy: number, dWidth: number, dHeight: number): void;
}

export interface TicketCardRenderImages {
  qr: CardCanvasImage;
  background: CardCanvasImage | null;
  header: CardCanvasImage | null;
}

export interface InvitationCardRenderImages {
  template: CardCanvasImage;
  qr: CardCanvasImage;
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function hexToRgba(hex: string, alpha: number, fallback: string): string {
  const normalized = isHexColor(hex) ? hex.slice(1) : fallback.slice(1);
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function contrastTextColor(hex: string): string {
  const normalized = isHexColor(hex) ? hex.slice(1) : DEFAULT_TICKET_ACCENT.slice(1);
  const red = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const green = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const luminance = red * 0.299 + green * 0.587 + blue * 0.114;
  return luminance > 0.65 ? '#0f172a' : '#ffffff';
}

function imageDimensions(image: CardCanvasImage): { width: number; height: number } {
  return {
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
  };
}

function drawCover(
  context: CardRenderContext,
  image: CardCanvasImage,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const { width: imageWidth, height: imageHeight } = imageDimensions(image);

  if (imageWidth === 0 || imageHeight === 0) {
    return;
  }

  const scale = Math.max(width / imageWidth, height / imageHeight);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;
  context.drawImage(
    image,
    x + (width - drawWidth) / 2,
    y + (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

function roundedRect(
  context: CardRenderContext,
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
  context: CardRenderContext,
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

export function drawTicketCard(
  context: CardRenderContext,
  input: TicketCardData,
  images: TicketCardRenderImages,
): void {
  const width = TICKET_CARD_WIDTH;
  const height = TICKET_CARD_HEIGHT;
  const accentColor = isHexColor(input.accentColor) ? input.accentColor : DEFAULT_TICKET_ACCENT;
  const backgroundImage = images.background;
  const headerImage = images.header;

  context.fillStyle = '#f1f5f9';
  context.fillRect(0, 0, width, height);

  if (backgroundImage) {
    drawCover(context, backgroundImage, 0, 0, width, height);
    context.fillStyle = 'rgba(241, 245, 249, 0.22)';
    context.fillRect(0, 0, width, height);
  }

  const headerHeight = 480;
  if (headerImage) {
    drawCover(context, headerImage, 0, 0, width, headerHeight);
    const overlay = context.createLinearGradient(0, 0, 0, headerHeight);
    overlay.addColorStop(0, 'rgba(15, 23, 42, 0.68)');
    overlay.addColorStop(0.55, 'rgba(15, 23, 42, 0.46)');
    overlay.addColorStop(1, 'rgba(15, 23, 42, 0.62)');
    context.fillStyle = overlay;
    context.fillRect(0, 0, width, headerHeight);
  } else if (backgroundImage) {
    context.fillStyle = 'rgba(15, 23, 42, 0.68)';
    context.fillRect(0, 0, width, headerHeight);
  } else {
    context.fillStyle = '#0f172a';
    context.fillRect(0, 0, width, headerHeight);
  }

  roundedRect(context, 80, 72, 272, 56, 28);
  context.fillStyle = accentColor;
  context.fill();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = contrastTextColor(accentColor);
  context.font = '700 24px Arial, sans-serif';
  context.fillText('TIKET PESERTA', 80 + 136, 72 + 28);

  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#ffffff';
  context.font = '700 56px Arial, sans-serif';
  const eventLines = wrapText(context, input.eventName, width - 160, 2);
  let headerY = 206;
  for (const line of eventLines) {
    context.fillText(line, 80, headerY);
    headerY += 64;
  }

  context.fillStyle = '#cbd5e1';
  context.font = '400 30px Arial, sans-serif';
  const dateText = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: input.timezone,
  }).format(new Date(input.eventStartsAt));
  const metaLines = [dateText, input.location].filter((value): value is string => Boolean(value));
  for (const line of metaLines) {
    const [part] = wrapText(context, line, width - 160, 1);
    if (part && headerY <= headerHeight - 24) {
      context.fillText(part, 80, headerY);
      headerY += 40;
    }
  }

  const cardX = 60;
  const cardY = 480;
  const cardWidth = width - cardX * 2;
  const cardHeight = height - cardY - 40;
  context.save();
  context.shadowColor = 'rgba(15, 23, 42, 0.18)';
  context.shadowBlur = 40;
  context.shadowOffsetY = 16;
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 36);
  context.fillStyle = '#ffffff';
  context.fill();
  context.restore();
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 36);
  context.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  context.lineWidth = 2;
  context.stroke();

  context.fillStyle = '#94a3b8';
  context.font = '700 24px Arial, sans-serif';
  context.fillText('PESERTA', 120, cardY + 88);

  context.fillStyle = '#0f172a';
  context.font = '700 56px Arial, sans-serif';
  const nameLines = wrapText(context, input.participantName, cardWidth - 120, 2);
  let nameY = cardY + 152;
  for (const line of nameLines) {
    context.fillText(line, 120, nameY);
    nameY += 64;
  }

  context.fillStyle = '#94a3b8';
  context.font = '700 22px Arial, sans-serif';
  context.fillText('NOMOR REGISTRASI', 120, cardY + 284);
  context.fillStyle = '#334155';
  context.font = '700 34px "Courier New", monospace';
  context.fillText(input.registrationNumber, 120, cardY + 330);

  const qrBoxSize = 440;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = cardY + 386;
  roundedRect(context, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
  context.fillStyle = '#ffffff';
  context.fill();
  context.strokeStyle = hexToRgba(accentColor, 0.45, DEFAULT_TICKET_ACCENT);
  context.lineWidth = 3;
  context.stroke();

  const qrInset = 24;
  const previousSmoothing = context.imageSmoothingEnabled;
  context.imageSmoothingEnabled = false;
  context.drawImage(
    images.qr,
    qrBoxX + qrInset,
    qrBoxY + qrInset,
    qrBoxSize - qrInset * 2,
    qrBoxSize - qrInset * 2,
  );
  context.imageSmoothingEnabled = previousSmoothing;

  context.textAlign = 'center';
  context.fillStyle = '#475569';
  context.font = '600 26px Arial, sans-serif';
  context.fillText(
    'Tunjukkan QR ini kepada operator saat check-in.',
    width / 2,
    qrBoxY + qrBoxSize + 58,
  );
  context.fillStyle = '#94a3b8';
  context.font = '400 22px Arial, sans-serif';
  context.fillText(
    'QR bersifat pribadi dan dapat dicabut oleh penyelenggara.',
    width / 2,
    cardY + cardHeight - 44,
  );
}

export function drawInvitationCard(
  context: CardRenderContext,
  data: InvitationCardData,
  images: InvitationCardRenderImages,
  width: number,
  height: number,
): void {
  const accentColor = isHexColor(data.accentColor) ? data.accentColor : DEFAULT_INVITATION_ACCENT;
  const panelColor = isHexColor(data.panelColor) ? data.panelColor : DEFAULT_INVITATION_PANEL;
  const textColor = isHexColor(data.textColor) ? data.textColor : DEFAULT_INVITATION_TEXT;
  const heading = data.heading?.trim() || 'KARTU UNDANGAN';
  const panelAtTop = data.panelPosition === 'top';
  const qrAtLeft = data.qrPosition === 'left';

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

  context.drawImage(images.template, 0, 0, width, height);

  roundedRect(context, panelX, panelY, panelWidth, panelHeight, Math.round(baseSize * 0.8));
  context.fillStyle = hexToRgba(panelColor, 0.94, DEFAULT_INVITATION_PANEL);
  context.fill();
  context.strokeStyle = hexToRgba(textColor, 0.1, DEFAULT_INVITATION_TEXT);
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

  context.fillStyle = hexToRgba(textColor, 0.82, DEFAULT_INVITATION_TEXT);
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

  context.fillStyle = hexToRgba(textColor, 0.68, DEFAULT_INVITATION_TEXT);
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
  context.strokeStyle = hexToRgba(textColor, 0.14, DEFAULT_INVITATION_TEXT);
  context.stroke();

  const qrInset = Math.round(qrBoxSize * 0.09);
  context.drawImage(
    images.qr,
    qrBoxX + qrInset,
    qrBoxY + qrInset,
    qrBoxSize - qrInset * 2,
    qrBoxSize - qrInset * 2,
  );
}
