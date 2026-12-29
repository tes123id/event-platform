export interface ParticipantTicketCardInput {
  eventName: string;
  eventStartsAt: string;
  eventTimezone: string;
  eventLocation: string | null;
  participantName: string;
  registrationNumber: string;
  qrImageDataUrl: string;
}

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1600;

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat gambar QR.'));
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

export async function renderParticipantTicketCard(
  input: ParticipantTicketCardInput,
): Promise<string> {
  const qr = await loadImage(input.qrImageDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Gagal menyiapkan kanvas tiket.');
  }

  context.fillStyle = '#f1f5f9';
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const headerHeight = 480;
  context.fillStyle = '#0f172a';
  context.fillRect(0, 0, CARD_WIDTH, headerHeight);

  roundedRect(context, 80, 72, 272, 56, 28);
  context.fillStyle = '#4f46e5';
  context.fill();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#ffffff';
  context.font = '700 24px Arial, sans-serif';
  context.fillText('TIKET PESERTA', 80 + 136, 72 + 28);

  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#ffffff';
  context.font = '700 56px Arial, sans-serif';
  const eventLines = wrapText(context, input.eventName, CARD_WIDTH - 160, 2);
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
    timeZone: input.eventTimezone,
  }).format(new Date(input.eventStartsAt));
  const metaLines = [dateText, input.eventLocation].filter((value): value is string =>
    Boolean(value),
  );
  for (const line of metaLines) {
    const [part] = wrapText(context, line, CARD_WIDTH - 160, 1);
    if (part && headerY <= headerHeight - 24) {
      context.fillText(part, 80, headerY);
      headerY += 40;
    }
  }

  const cardX = 60;
  const cardY = 480;
  const cardWidth = CARD_WIDTH - cardX * 2;
  const cardHeight = CARD_HEIGHT - cardY - 40;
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
  const qrBoxX = (CARD_WIDTH - qrBoxSize) / 2;
  const qrBoxY = cardY + 386;
  roundedRect(context, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
  context.fillStyle = '#ffffff';
  context.fill();
  context.strokeStyle = 'rgba(15, 23, 42, 0.12)';
  context.lineWidth = 2;
  context.stroke();

  const qrInset = 24;
  const previousSmoothing = context.imageSmoothingEnabled;
  context.imageSmoothingEnabled = false;
  context.drawImage(
    qr,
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
    CARD_WIDTH / 2,
    qrBoxY + qrBoxSize + 58,
  );
  context.fillStyle = '#94a3b8';
  context.font = '400 22px Arial, sans-serif';
  context.fillText(
    'QR bersifat pribadi dan dapat dicabut oleh penyelenggara.',
    CARD_WIDTH / 2,
    cardY + cardHeight - 44,
  );

  return canvas.toDataURL('image/png');
}
