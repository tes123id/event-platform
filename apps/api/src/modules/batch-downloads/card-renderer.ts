import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage, type Image as CanvasImage } from '@napi-rs/canvas';
import {
  drawInvitationCard,
  drawTicketCard,
  TICKET_CARD_HEIGHT,
  TICKET_CARD_WIDTH,
  type CardCanvasImage,
  type CardRenderContext,
  type InvitationCardData,
  type TicketCardData,
} from '@event-platform/shared';
import { env } from '../../config/env';

export interface TicketCardImageCache {
  background: CanvasImage | null;
  header: CanvasImage | null;
}

function resolveUploadFile(url: string): string | null {
  if (!url.startsWith('/uploads/')) {
    return null;
  }

  const uploadRoot = path.resolve(env.UPLOAD_DIR);
  const filePath = path.resolve(uploadRoot, url.slice('/uploads/'.length));

  if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) {
    return null;
  }

  return filePath;
}

async function loadUploadImage(url: string): Promise<CanvasImage> {
  const filePath = resolveUploadFile(url);

  if (!filePath) {
    throw new Error('Lokasi gambar tidak valid.');
  }

  const buffer = await readFile(filePath);
  return loadImage(buffer);
}

export async function loadOptionalUploadImage(url: string | null): Promise<CanvasImage | null> {
  if (!url) {
    return null;
  }

  try {
    return await loadUploadImage(url);
  } catch {
    return null;
  }
}

export async function loadTicketCardImageCache(
  backgroundImageUrl: string | null,
  headerImageUrl: string | null,
): Promise<TicketCardImageCache> {
  const [background, header] = await Promise.all([
    loadOptionalUploadImage(backgroundImageUrl),
    loadOptionalUploadImage(headerImageUrl),
  ]);

  return { background, header };
}

export async function loadInvitationTemplate(url: string): Promise<CanvasImage> {
  try {
    return await loadUploadImage(url);
  } catch {
    throw new Error('Template kartu undangan tidak dapat dimuat.');
  }
}

export async function renderTicketCardPng(
  data: TicketCardData,
  qrBuffer: Buffer,
  images: TicketCardImageCache,
): Promise<Buffer> {
  const qr = await loadImage(qrBuffer);
  const canvas = createCanvas(TICKET_CARD_WIDTH, TICKET_CARD_HEIGHT);
  const context = canvas.getContext('2d');

  drawTicketCard(context as unknown as CardRenderContext, data, {
    qr: qr as unknown as CardCanvasImage,
    background: images.background as unknown as CardCanvasImage | null,
    header: images.header as unknown as CardCanvasImage | null,
  });

  return canvas.toBuffer('image/png');
}

export async function renderInvitationCardPng(
  data: InvitationCardData,
  template: CanvasImage,
  qrBuffer: Buffer,
): Promise<Buffer> {
  const width = template.naturalWidth || template.width;
  const height = template.naturalHeight || template.height;

  if (width === 0 || height === 0) {
    throw new Error('Gagal menyiapkan kanvas kartu.');
  }

  if (width > 8000 || height > 8000 || width * height > 40_000_000) {
    throw new Error('Dimensi template terlalu besar. Gunakan gambar maksimal 8000 piksel.');
  }

  const qr = await loadImage(qrBuffer);
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');

  drawInvitationCard(
    context as unknown as CardRenderContext,
    data,
    {
      template: template as unknown as CardCanvasImage,
      qr: qr as unknown as CardCanvasImage,
    },
    width,
    height,
  );

  return canvas.toBuffer('image/png');
}
