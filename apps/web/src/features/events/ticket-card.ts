import {
  drawTicketCard,
  TICKET_CARD_HEIGHT,
  TICKET_CARD_WIDTH,
  type CardCanvasImage,
  type CardRenderContext,
  type TicketCardData,
} from '@event-platform/shared';

export type ParticipantTicketCardInput = TicketCardData;

function loadImage(
  source: string,
  errorMessage = 'Gagal memuat gambar.',
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(errorMessage));
    image.src = source;
  });
}

function loadOptionalImage(source: string | null): Promise<HTMLImageElement | null> {
  if (!source) {
    return Promise.resolve(null);
  }

  return loadImage(source).catch(() => null);
}

export async function renderParticipantTicketCard(
  input: ParticipantTicketCardInput,
): Promise<string> {
  const [qr, backgroundImage, headerImage] = await Promise.all([
    loadImage(input.qrImageDataUrl, 'Gagal memuat gambar QR.'),
    loadOptionalImage(input.backgroundImageUrl),
    loadOptionalImage(input.headerImageUrl),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = TICKET_CARD_WIDTH;
  canvas.height = TICKET_CARD_HEIGHT;
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Gagal menyiapkan kanvas tiket.');
  }

  drawTicketCard(context as unknown as CardRenderContext, input, {
    qr: qr as unknown as CardCanvasImage,
    background: backgroundImage as unknown as CardCanvasImage | null,
    header: headerImage as unknown as CardCanvasImage | null,
  });

  return canvas.toDataURL('image/png');
}
