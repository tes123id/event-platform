import { describe, expect, it } from 'vitest';
import {
  drawInvitationCard,
  type CardCanvasGradient,
  type CardCanvasImage,
  type CardRenderContext,
  type InvitationCardData,
  type InvitationCardPanelPosition,
  type InvitationCardQrVerticalPosition,
} from './index';

interface DrawImageCall {
  image: CardCanvasImage;
  dx: number;
  dy: number;
  width: number;
  height: number;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface RecordedContext {
  context: CardRenderContext;
  fillTextCalls: Array<{ text: string; x: number; y: number }>;
  drawImageCalls: DrawImageCall[];
  filledRects: Rect[];
}

function createRecordingContext(): RecordedContext {
  const fillTextCalls: Array<{ text: string; x: number; y: number }> = [];
  const drawImageCalls: DrawImageCall[] = [];
  const filledRects: Rect[] = [];
  const gradient: CardCanvasGradient = { addColorStop: () => undefined };
  let pathPoints: Array<{ x: number; y: number }> = [];

  const context: CardRenderContext = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '16px Arial',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    fillRect: () => undefined,
    beginPath: () => {
      pathPoints = [];
    },
    moveTo: (x, y) => {
      pathPoints.push({ x, y });
    },
    arcTo: (x1, y1, x2, y2) => {
      pathPoints.push({ x: x1, y: y1 }, { x: x2, y: y2 });
    },
    closePath: () => undefined,
    fill: () => {
      if (pathPoints.length === 0) {
        return;
      }

      const xs = pathPoints.map((point) => point.x);
      const ys = pathPoints.map((point) => point.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      filledRects.push({
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
      });
    },
    stroke: () => undefined,
    clip: () => undefined,
    arc: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    fillText: (text, x, y) => {
      fillTextCalls.push({ text, x, y });
    },
    measureText: (text) => {
      const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(context.font);
      const fontSize = sizeMatch ? Number(sizeMatch[1]) : 16;
      return { width: text.length * fontSize * 0.55 };
    },
    createLinearGradient: () => gradient,
    drawImage: (image, dx, dy, width, height) => {
      drawImageCalls.push({ image, dx, dy, width, height });
    },
  };

  return { context, fillTextCalls, drawImageCalls, filledRects };
}

function invitationData(
  orientation: 'portrait' | 'landscape',
  overrides: Partial<InvitationCardData> = {},
): InvitationCardData {
  return {
    participantName: 'Nama Peserta',
    registrationNumber: 'REG-2026-0001',
    eventName: 'Nama Event',
    eventStartsAt: '2026-06-15T09:00:00Z',
    timezone: 'Asia/Jakarta',
    location: 'Jakarta Convention Center',
    qrImageDataUrl: '',
    templateUrl: '',
    orientation,
    showText: true,
    accentColor: '#4f46e5',
    panelColor: '#ffffff',
    textColor: '#0f172a',
    heading: 'KARTU UNDANGAN',
    panelPosition: 'bottom',
    panelCustomY: 50,
    qrPosition: 'right',
    qrVerticalPosition: 'center',
    qrCustomY: 50,
    ...overrides,
  };
}

describe('drawInvitationCard alignment', () => {
  it.each([
    { orientation: 'portrait' as const, width: 1080, height: 1350 },
    { orientation: 'landscape' as const, width: 1350, height: 1080 },
  ])(
    'uses symmetric panel padding and centers the data and QR code vertically for $orientation',
    ({ orientation, width, height }) => {
      const template: CardCanvasImage = { width, height };
      const qr: CardCanvasImage = { width: 400, height: 400 };
      const { context, fillTextCalls, drawImageCalls, filledRects } = createRecordingContext();

      drawInvitationCard(context, invitationData(orientation), { template, qr }, width, height);

      const panelRect = filledRects[0];
      const qrBoxRect = filledRects[1];
      const qrCall = drawImageCalls.find((call) => call.image === qr);
      expect(panelRect).toBeTruthy();
      expect(qrBoxRect).toBeTruthy();
      expect(qrCall).toBeTruthy();
      expect(fillTextCalls.length).toBeGreaterThan(1);

      const inner = Math.round(Math.min(width, height) * 0.036);
      const panelRight = panelRect!.x + panelRect!.width;
      const panelBottom = panelRect!.y + panelRect!.height;
      const qrRight = qrBoxRect!.x + qrBoxRect!.width;
      const qrBottom = qrBoxRect!.y + qrBoxRect!.height;

      expect((fillTextCalls[0]?.x ?? 0) - panelRect!.x).toBe(inner);
      expect(panelRight - qrRight).toBe(inner);
      expect(qrBoxRect!.y - panelRect!.y).toBeCloseTo(inner, 5);
      expect(panelBottom - qrBottom).toBeCloseTo(inner, 5);

      const qrCenterY = (qrCall?.dy ?? 0) + (qrCall?.height ?? 0) / 2;
      expect(qrCenterY).toBeCloseTo(panelRect!.y + panelRect!.height / 2, 5);

      const firstTextY = fillTextCalls[0]?.y ?? 0;
      const lastTextY = fillTextCalls[fillTextCalls.length - 1]?.y ?? 0;
      const textBlockCenterY = (firstTextY + lastTextY) / 2;
      expect(Math.abs(textBlockCenterY - qrCenterY)).toBeLessThanOrEqual(6);
    },
  );

  it.each([
    { orientation: 'portrait' as const, width: 1080, height: 1350 },
    { orientation: 'landscape' as const, width: 1350, height: 1080 },
  ])(
    'positions the text panel at top, center, bottom, and custom for $orientation',
    ({ orientation, width, height }) => {
      const template: CardCanvasImage = { width, height };
      const qr: CardCanvasImage = { width: 400, height: 400 };
      const margin = Math.round(width * 0.035);
      const positions: Array<{ position: InvitationCardPanelPosition; customY?: number }> = [
        { position: 'top' },
        { position: 'center' },
        { position: 'bottom' },
        { position: 'custom', customY: 25 },
      ];

      for (const { position, customY } of positions) {
        const { context, filledRects } = createRecordingContext();
        drawInvitationCard(
          context,
          invitationData(orientation, {
            panelPosition: position,
            panelCustomY: customY ?? 50,
          }),
          { template, qr },
          width,
          height,
        );

        const panelRect = filledRects[0];
        expect(panelRect).toBeTruthy();
        const minY = margin;
        const maxY = height - panelRect!.height - margin;
        const expectedY =
          position === 'top'
            ? minY
            : position === 'bottom'
              ? maxY
              : position === 'center'
                ? Math.round((minY + maxY) / 2)
                : Math.round(minY + ((maxY - minY) * (customY ?? 50)) / 100);
        expect(panelRect!.y).toBe(expectedY);
      }
    },
  );

  it.each([
    { orientation: 'portrait' as const, width: 1080, height: 1350 },
    { orientation: 'landscape' as const, width: 1350, height: 1080 },
  ])(
    'renders only a proportionally padded QR box at top, center, bottom, and custom for $orientation',
    ({ orientation, width, height }) => {
      const template: CardCanvasImage = { width, height };
      const qr: CardCanvasImage = { width: 400, height: 400 };
      const minSide = Math.min(width, height);
      const qrPadding = Math.round(minSide * 0.06);
      const qrBoxSize = Math.round(minSide * 0.58);
      const qrInset = Math.round(qrBoxSize * 0.09);
      const positions: Array<{ position: InvitationCardQrVerticalPosition; customY?: number }> = [
        { position: 'top' },
        { position: 'center' },
        { position: 'bottom' },
        { position: 'custom', customY: 25 },
      ];

      for (const { position, customY } of positions) {
        const { context, fillTextCalls, drawImageCalls, filledRects } = createRecordingContext();
        drawInvitationCard(
          context,
          invitationData(orientation, {
            showText: false,
            qrVerticalPosition: position,
            qrCustomY: customY ?? 50,
          }),
          { template, qr },
          width,
          height,
        );

        expect(fillTextCalls).toHaveLength(0);
        expect(filledRects).toHaveLength(1);
        const qrBoxRect = filledRects[0]!;
        const expectedX = Math.round((width - qrBoxSize) / 2);
        const minY = qrPadding;
        const maxY = height - qrPadding - qrBoxSize;
        const expectedY =
          position === 'top'
            ? minY
            : position === 'bottom'
              ? maxY
              : position === 'center'
                ? Math.round((minY + maxY) / 2)
                : Math.round(minY + ((maxY - minY) * (customY ?? 50)) / 100);

        expect(qrBoxRect.x).toBe(expectedX);
        expect(qrBoxRect.y).toBe(expectedY);
        expect(qrBoxRect.width).toBe(qrBoxSize);
        expect(qrBoxRect.height).toBe(qrBoxSize);
        expect(width - qrBoxRect.x - qrBoxRect.width).toBe(expectedX);

        const qrCall = drawImageCalls.find((call) => call.image === qr);
        expect(qrCall).toBeTruthy();
        expect(qrCall!.dx).toBe(expectedX + qrInset);
        expect(qrCall!.dy).toBe(expectedY + qrInset);
        expect(qrCall!.width).toBe(qrBoxSize - qrInset * 2);
        expect(qrCall!.height).toBe(qrBoxSize - qrInset * 2);
      }
    },
  );
});
