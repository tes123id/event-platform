import type { InvitationCardVerticalPosition } from './card-style';
import type { InvitationCardData } from './invitation-cards';
import type { TicketCardData } from './ticket-cards';

export const TICKET_CARD_WIDTH = 1080;
export const TICKET_CARD_HEIGHT = 1600;
export const TICKET_CARD_HEADER_HEIGHT = 420;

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
  clip(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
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

function fillCircle(
  context: CardRenderContext,
  x: number,
  y: number,
  radius: number,
  fillStyle: string,
): void {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.closePath();
  context.fillStyle = fillStyle;
  context.fill();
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
    let last = lines[maxLines - 1] ?? '';
    const consumed = lines.join(' ');
    const truncated = consumed.length < text.length;

    if (truncated || context.measureText(last).width > maxWidth) {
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
  const headerHeight = TICKET_CARD_HEADER_HEIGHT;
  const headerTextVisible = !headerImage || input.showHeaderText !== false;
  const cardX = 60;
  const cardY = headerHeight + 56;
  const cardWidth = width - cardX * 2;
  const cardBottom = height - 44;
  const cardHeight = cardBottom - cardY;

  context.fillStyle = '#eef2f7';
  context.fillRect(0, 0, width, height);

  if (backgroundImage) {
    drawCover(context, backgroundImage, 0, 0, width, height);
    context.fillStyle = 'rgba(241, 245, 249, 0.22)';
    context.fillRect(0, 0, width, height);
  }

  context.save();
  roundedRect(context, 0, 0, width, headerHeight, 0);
  context.clip();

  if (headerImage) {
    drawCover(context, headerImage, 0, 0, width, headerHeight);

    if (headerTextVisible) {
      const overlay = context.createLinearGradient(0, 0, 0, headerHeight);
      overlay.addColorStop(0, 'rgba(15, 23, 42, 0.76)');
      overlay.addColorStop(0.55, 'rgba(15, 23, 42, 0.54)');
      overlay.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
      context.fillStyle = overlay;
      context.fillRect(0, 0, width, headerHeight);
    }
  } else if (backgroundImage) {
    const overlay = context.createLinearGradient(0, 0, 0, headerHeight);
    overlay.addColorStop(0, 'rgba(15, 23, 42, 0.78)');
    overlay.addColorStop(1, 'rgba(15, 23, 42, 0.66)');
    context.fillStyle = overlay;
    context.fillRect(0, 0, width, headerHeight);
  } else {
    const headerGradient = context.createLinearGradient(0, 0, width, headerHeight);
    headerGradient.addColorStop(0, '#0f172a');
    headerGradient.addColorStop(0.55, '#172033');
    headerGradient.addColorStop(1, '#1e293b');
    context.fillStyle = headerGradient;
    context.fillRect(0, 0, width, headerHeight);
  }

  if (headerTextVisible) {
    fillCircle(context, width - 120, -40, 250, hexToRgba(accentColor, 0.22, DEFAULT_TICKET_ACCENT));
    fillCircle(
      context,
      width - 20,
      headerHeight + 50,
      170,
      hexToRgba(accentColor, 0.14, DEFAULT_TICKET_ACCENT),
    );
    fillCircle(context, 40, headerHeight + 70, 110, 'rgba(255, 255, 255, 0.05)');
  }
  context.restore();

  if (headerTextVisible) {
    const badgeLabel = 'TIKET PESERTA';
    context.font = '700 24px Arial, sans-serif';
    const badgeX = 80;
    const badgeY = 58;
    const badgeHeight = 52;
    const badgeWidth = Math.ceil(context.measureText(badgeLabel).width) + 64;
    roundedRect(context, badgeX, badgeY, badgeWidth, badgeHeight, badgeHeight / 2);
    context.fillStyle = accentColor;
    context.fill();
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillStyle = contrastTextColor(accentColor);
    context.fillText(badgeLabel, badgeX + 32, badgeY + badgeHeight / 2 + 1);

    context.textBaseline = 'top';
    context.fillStyle = '#ffffff';
    context.font = '700 56px Arial, sans-serif';
    const eventLines = wrapText(context, input.eventName, width - 160, 2);
    let headerY = 136;
    for (const line of eventLines) {
      context.fillText(line, 80, headerY);
      headerY += 66;
    }

    headerY += 14;
    context.fillStyle = '#dbe3ee';
    context.font = '400 28px Arial, sans-serif';
    const dateText = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone: input.timezone,
    }).format(new Date(input.eventStartsAt));
    const metaLines = [dateText, input.location].filter((value): value is string => Boolean(value));
    for (const line of metaLines) {
      const [part] = wrapText(context, line, width - 160, 1);
      if (part && headerY <= headerHeight - 62) {
        context.fillText(part, 80, headerY);
        headerY += 38;
      }
    }
  }

  context.save();
  context.shadowColor = 'rgba(15, 23, 42, 0.2)';
  context.shadowBlur = 48;
  context.shadowOffsetY = 18;
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 40);
  context.fillStyle = '#ffffff';
  context.fill();
  context.restore();
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 40);
  context.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  context.lineWidth = 2;
  context.stroke();

  const contentX = cardX + 60;
  const contentWidth = cardWidth - 120;

  roundedRect(context, contentX, cardY + 56, 84, 8, 4);
  context.fillStyle = accentColor;
  context.fill();

  context.textAlign = 'left';
  context.textBaseline = 'top';
  context.fillStyle = '#64748b';
  context.font = '700 22px Arial, sans-serif';
  context.fillText('PESERTA', contentX, cardY + 88);

  context.fillStyle = '#0f172a';
  context.font = '700 56px Arial, sans-serif';
  const nameLines = wrapText(context, input.participantName, contentWidth, 2);
  let nameY = cardY + 128;
  for (const line of nameLines) {
    context.fillText(line, contentX, nameY);
    nameY += 66;
  }

  const registrationLabelY = nameY + 40;
  context.fillStyle = '#64748b';
  context.font = '700 22px Arial, sans-serif';
  context.fillText('NOMOR REGISTRASI', contentX, registrationLabelY);

  context.fillStyle = '#334155';
  context.font = '700 34px "Courier New", monospace';
  const [registrationLine] = wrapText(context, input.registrationNumber, contentWidth, 1);
  if (registrationLine) {
    context.fillText(registrationLine, contentX, registrationLabelY + 34);
  }
  const registrationBottom = registrationLabelY + 76;

  const qrBoxSize = 420;
  const qrInset = 22;
  const instructionHeight = 60;
  const instructionWidth = 780;
  const instructionGap = 30;
  const qrGroupHeight = qrBoxSize + instructionGap + instructionHeight;
  const footnoteBaseline = cardBottom - 44;
  const footnoteTop = footnoteBaseline - 28;
  const minQrTop = registrationBottom + 46;
  const maxQrTop = footnoteTop - 34 - qrGroupHeight;
  let qrBoxY = Math.floor(minQrTop + Math.max(0, maxQrTop - minQrTop) / 2);
  if (qrBoxY < minQrTop) {
    qrBoxY = minQrTop;
  }
  const qrBoxX = (width - qrBoxSize) / 2;

  roundedRect(context, qrBoxX - 12, qrBoxY - 12, qrBoxSize + 24, qrBoxSize + 24, 40);
  context.fillStyle = hexToRgba(accentColor, 0.08, DEFAULT_TICKET_ACCENT);
  context.fill();
  roundedRect(context, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 30);
  context.fillStyle = '#ffffff';
  context.fill();
  context.strokeStyle = hexToRgba(accentColor, 0.45, DEFAULT_TICKET_ACCENT);
  context.lineWidth = 3;
  context.stroke();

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

  const instructionY = qrBoxY + qrBoxSize + instructionGap;
  roundedRect(
    context,
    (width - instructionWidth) / 2,
    instructionY,
    instructionWidth,
    instructionHeight,
    instructionHeight / 2,
  );
  context.fillStyle = '#f1f5f9';
  context.fill();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#334155';
  context.font = '600 24px Arial, sans-serif';
  context.fillText(
    'Tunjukkan QR ini kepada operator saat check-in.',
    width / 2,
    instructionY + instructionHeight / 2 + 1,
  );

  context.fillStyle = '#94a3b8';
  context.font = '400 21px Arial, sans-serif';
  context.textBaseline = 'alphabetic';
  context.fillText(
    'QR bersifat pribadi dan dapat dicabut oleh penyelenggara.',
    width / 2,
    footnoteBaseline,
  );
}

function resolveVerticalPosition(
  position: InvitationCardVerticalPosition,
  customY: number | undefined,
  minY: number,
  maxY: number,
): number {
  const safeMaxY = Math.max(minY, maxY);

  if (position === 'top') {
    return Math.round(minY);
  }

  if (position === 'bottom') {
    return Math.round(safeMaxY);
  }

  if (position === 'custom') {
    const percent =
      typeof customY === 'number' && Number.isFinite(customY)
        ? Math.min(100, Math.max(0, customY))
        : 50;
    return Math.round(minY + ((safeMaxY - minY) * percent) / 100);
  }

  return Math.round((minY + safeMaxY) / 2);
}

function drawInvitationQrBox(
  context: CardRenderContext,
  qr: CardCanvasImage,
  x: number,
  y: number,
  size: number,
  baseSize: number,
  lineWidth: number,
  strokeStyle: string,
): void {
  const radius = Math.max(Math.round(baseSize * 0.6), Math.round(size * 0.055));
  context.fillStyle = '#ffffff';
  roundedRect(context, x, y, size, size, radius);
  context.fill();
  context.strokeStyle = strokeStyle;
  context.lineWidth = lineWidth;
  context.stroke();

  const qrInset = Math.round(size * 0.09);
  context.drawImage(qr, x + qrInset, y + qrInset, size - qrInset * 2, size - qrInset * 2);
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
  const showText = data.showText !== false;
  const qrAtLeft = data.qrPosition === 'left';
  const baseSize = Math.max(12, Math.round(width / 42));
  const strokeWidth = Math.max(1, Math.round(width * 0.0015));

  context.drawImage(images.template, 0, 0, width, height);

  if (!showText) {
    const minSide = Math.min(width, height);
    const qrPadding = Math.round(minSide * 0.06);
    const qrBoxSize = Math.round(minSide * 0.58);
    const qrBoxX = Math.round((width - qrBoxSize) / 2);
    const qrBoxY = resolveVerticalPosition(
      data.qrVerticalPosition ?? 'center',
      data.qrCustomY,
      qrPadding,
      height - qrPadding - qrBoxSize,
    );

    drawInvitationQrBox(
      context,
      images.qr,
      qrBoxX,
      qrBoxY,
      qrBoxSize,
      baseSize,
      strokeWidth,
      hexToRgba(DEFAULT_INVITATION_TEXT, 0.14, DEFAULT_INVITATION_TEXT),
    );
    return;
  }

  const margin = Math.round(width * 0.035);
  const panelX = margin;
  const panelWidth = width - margin * 2;
  const inner = Math.round(Math.min(width, height) * 0.036);
  const qrBoxSize = Math.round(width * 0.17);
  const qrBoxX = qrAtLeft ? panelX + inner : panelX + panelWidth - inner - qrBoxSize;
  const textX = qrAtLeft ? qrBoxX + qrBoxSize + inner : panelX + inner;
  const textWidth = qrAtLeft ? panelX + panelWidth - inner - textX : qrBoxX - inner - textX;

  const textLines: Array<{
    text: string;
    font: string;
    color: string;
    lineHeight: number;
  }> = [];
  const headingFont = `700 ${Math.round(baseSize * 0.62)}px Arial, sans-serif`;
  const nameFont = `700 ${Math.round(baseSize * 1.2)}px Arial, sans-serif`;
  const eventFont = `600 ${Math.round(baseSize * 0.78)}px Arial, sans-serif`;
  const metaFont = `400 ${Math.round(baseSize * 0.68)}px Arial, sans-serif`;
  const headingLineHeight = Math.round(baseSize * 1.35);
  const nameLineHeight = Math.round(baseSize * 1.28);
  const eventLineHeight = Math.round(baseSize * 0.95);
  const metaLineHeight = Math.round(baseSize * 0.86);

  textLines.push({
    text: heading,
    font: headingFont,
    color: accentColor,
    lineHeight: headingLineHeight,
  });

  context.font = nameFont;
  for (const line of wrapText(context, data.participantName, textWidth, 2)) {
    textLines.push({
      text: line,
      font: nameFont,
      color: textColor,
      lineHeight: nameLineHeight,
    });
  }

  context.font = eventFont;
  const eventColor = hexToRgba(textColor, 0.82, DEFAULT_INVITATION_TEXT);
  for (const line of wrapText(context, data.eventName, textWidth, 2)) {
    textLines.push({
      text: line,
      font: eventFont,
      color: eventColor,
      lineHeight: eventLineHeight,
    });
  }

  const dateText = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: data.timezone,
  }).format(new Date(data.eventStartsAt));
  const metaLines = [dateText, data.location, `No. registrasi: ${data.registrationNumber}`].filter(
    Boolean,
  );
  const metaColor = hexToRgba(textColor, 0.68, DEFAULT_INVITATION_TEXT);

  context.font = metaFont;
  for (const line of metaLines) {
    for (const part of wrapText(context, line, textWidth, 2)) {
      textLines.push({
        text: part,
        font: metaFont,
        color: metaColor,
        lineHeight: metaLineHeight,
      });
    }
  }

  const textBlockHeight = textLines.reduce((total, line) => total + line.lineHeight, 0);
  const contentHeight = Math.max(textBlockHeight, qrBoxSize);
  const panelHeight = contentHeight + inner * 2;
  const panelY = resolveVerticalPosition(
    data.panelPosition ?? 'bottom',
    data.panelCustomY,
    margin,
    height - panelHeight - margin,
  );
  const qrBoxY = panelY + inner + (contentHeight - qrBoxSize) / 2;
  let textY = panelY + inner + (contentHeight - textBlockHeight) / 2;

  roundedRect(context, panelX, panelY, panelWidth, panelHeight, Math.round(baseSize * 0.8));
  context.fillStyle = hexToRgba(panelColor, 0.94, DEFAULT_INVITATION_PANEL);
  context.fill();
  context.strokeStyle = hexToRgba(textColor, 0.1, DEFAULT_INVITATION_TEXT);
  context.lineWidth = strokeWidth;
  context.stroke();

  context.textAlign = 'left';
  context.textBaseline = 'middle';

  for (const line of textLines) {
    context.font = line.font;
    context.fillStyle = line.color;
    context.fillText(line.text, textX, textY + line.lineHeight / 2);
    textY += line.lineHeight;
  }

  drawInvitationQrBox(
    context,
    images.qr,
    qrBoxX,
    qrBoxY,
    qrBoxSize,
    baseSize,
    strokeWidth,
    hexToRgba(textColor, 0.14, DEFAULT_INVITATION_TEXT),
  );
}
