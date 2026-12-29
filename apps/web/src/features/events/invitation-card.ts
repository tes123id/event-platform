import {
  drawInvitationCard,
  type CardCanvasImage,
  type CardRenderContext,
  type InvitationCardData,
} from '@event-platform/shared';

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat gambar.'));
    image.src = source;
  });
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

  drawInvitationCard(
    context as unknown as CardRenderContext,
    data,
    {
      template: template as unknown as CardCanvasImage,
      qr: qr as unknown as CardCanvasImage,
    },
    canvas.width,
    canvas.height,
  );

  return canvas.toDataURL('image/png');
}
