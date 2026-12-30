import { Crop, LoaderCircle, Minus, Plus, RotateCcw, Save, X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { cn } from '../../../lib/cn';

export interface ImageCropSpec {
  width: number;
  height: number;
  title: string;
  maxPreviewWidth: string;
  filePrefix: string;
}

export interface ImageCropRatioOption {
  id: string;
  label: string;
  width: number;
  height: number;
}

interface ImageCropDialogProps {
  spec: ImageCropSpec;
  ratioOptions?: ImageCropRatioOption[];
  confirmLabel?: string;
  file: File;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (file: File) => void;
}

interface Position {
  x: number;
  y: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const STEP_ZOOM = 0.1;
const MAX_UPLOAD_SIZE = 5 * 1024 * 1024;

function gcd(a: number, b: number): number {
  let left = Math.abs(a);
  let right = Math.abs(b);

  while (right > 0) {
    const remainder = left % right;
    left = right;
    right = remainder;
  }

  return left || 1;
}

function aspectRatioLabel(width: number, height: number): string {
  const divisor = gcd(width, height);
  return `${width / divisor}:${height / divisor}`;
}

interface CropMetrics {
  widthScale: number;
  heightScale: number;
}

function cropMetrics(
  imageWidth: number,
  imageHeight: number,
  targetWidth: number,
  targetHeight: number,
  zoom: number,
): CropMetrics {
  const imageAspect = imageWidth / imageHeight;
  const targetAspect = targetWidth / targetHeight;

  return {
    widthScale: Math.max(1, imageAspect / targetAspect) * zoom,
    heightScale: Math.max(1, targetAspect / imageAspect) * zoom,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

async function createCroppedFile(
  image: HTMLImageElement,
  dimensions: { width: number; height: number },
  spec: ImageCropSpec,
  zoom: number,
  position: Position,
): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Gagal menyiapkan kanvas gambar.');
  }

  const metrics = cropMetrics(dimensions.width, dimensions.height, spec.width, spec.height, zoom);
  const sourceWidth = dimensions.width / metrics.widthScale;
  const sourceHeight = dimensions.height / metrics.heightScale;
  const sourceX = position.x * (dimensions.width - sourceWidth);
  const sourceY = position.y * (dimensions.height - sourceHeight);

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    spec.width,
    spec.height,
  );

  let blob = await canvasToBlob(canvas, 'image/webp', 0.92);

  if (!blob) {
    blob = await canvasToBlob(canvas, 'image/png');
  }

  if (!blob) {
    throw new Error('Gagal menyiapkan gambar.');
  }

  if (blob.size > MAX_UPLOAD_SIZE) {
    const flattened = document.createElement('canvas');
    flattened.width = spec.width;
    flattened.height = spec.height;
    const flatContext = flattened.getContext('2d');

    if (flatContext) {
      flatContext.fillStyle = '#ffffff';
      flatContext.fillRect(0, 0, spec.width, spec.height);
      flatContext.drawImage(canvas, 0, 0);
      const jpeg = await canvasToBlob(flattened, 'image/jpeg', 0.85);

      if (jpeg && jpeg.size < blob.size) {
        blob = jpeg;
      }
    }
  }

  const type = blob.type || 'image/webp';
  const extension = type === 'image/png' ? 'png' : type === 'image/jpeg' ? 'jpg' : 'webp';

  return new File([blob], `${spec.filePrefix}-${Date.now()}.${extension}`, { type });
}

export function ImageCropDialog({
  spec,
  ratioOptions,
  confirmLabel = 'Simpan gambar',
  file,
  busy,
  error,
  onCancel,
  onConfirm,
}: ImageCropDialogProps) {
  const availableRatios = ratioOptions && ratioOptions.length > 0 ? ratioOptions : null;
  const frameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPosition: Position;
  } | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedRatioId, setSelectedRatioId] = useState(() => availableRatios?.[0]?.id ?? null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [position, setPosition] = useState<Position>({ x: 0.5, y: 0.5 });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    let cancelled = false;

    image.onload = () => {
      if (cancelled) {
        return;
      }

      if (!image.naturalWidth || !image.naturalHeight) {
        setLoadError('Ukuran gambar tidak valid.');
        return;
      }

      imageRef.current = image;
      setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
      setSrc(url);
    };
    image.onerror = () => {
      if (!cancelled) {
        setLoadError('Gagal memuat gambar. Pastikan file berupa gambar yang valid.');
      }
    };
    image.src = url;

    return () => {
      cancelled = true;
      imageRef.current = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const working = busy || exporting;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !working) {
        onCancel();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, working]);

  const activeRatio =
    availableRatios?.find((option) => option.id === selectedRatioId) ?? availableRatios?.[0];
  const activeSpec: ImageCropSpec = activeRatio
    ? { ...spec, width: activeRatio.width, height: activeRatio.height }
    : spec;
  const ratioLabel = aspectRatioLabel(activeSpec.width, activeSpec.height);
  const metrics = dimensions
    ? cropMetrics(dimensions.width, dimensions.height, activeSpec.width, activeSpec.height, zoom)
    : null;
  const canAdjust = Boolean(dimensions) && !working;
  const displayError = localError ?? loadError ?? error;

  function updateZoom(value: number) {
    setZoom(clamp(value, MIN_ZOOM, MAX_ZOOM));
  }

  function resetAdjustments() {
    setZoom(MIN_ZOOM);
    setPosition({ x: 0.5, y: 0.5 });
  }

  function selectRatio(id: string) {
    if (!canAdjust || id === selectedRatioId) {
      return;
    }

    setSelectedRatioId(id);
    resetAdjustments();
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!canAdjust || !dimensions) {
      return;
    }

    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const frame = frameRef.current;

    if (!frame) {
      return;
    }

    frame.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPosition: position,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const frame = frameRef.current;

    if (!drag || drag.pointerId !== event.pointerId || !frame || !dimensions) {
      return;
    }

    const rect = frame.getBoundingClientRect();
    const currentMetrics = cropMetrics(
      dimensions.width,
      dimensions.height,
      activeSpec.width,
      activeSpec.height,
      zoom,
    );
    const overflowX = rect.width * (currentMetrics.widthScale - 1);
    const overflowY = rect.height * (currentMetrics.heightScale - 1);
    const nextX =
      overflowX > 0
        ? clamp(drag.startPosition.x - (event.clientX - drag.startX) / overflowX, 0, 1)
        : 0.5;
    const nextY =
      overflowY > 0
        ? clamp(drag.startPosition.y - (event.clientY - drag.startY) / overflowY, 0, 1)
        : 0.5;

    setPosition({ x: nextX, y: nextY });
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const frame = frameRef.current;

    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    if (frame?.hasPointerCapture(event.pointerId)) {
      frame.releasePointerCapture(event.pointerId);
    }

    dragRef.current = null;
  }

  async function handleConfirm() {
    const image = imageRef.current;

    if (!image || !dimensions || working) {
      return;
    }

    setExporting(true);
    setLocalError(null);

    try {
      const cropped = await createCroppedFile(image, dimensions, activeSpec, zoom, position);
      onConfirm(cropped);
    } catch (cropError) {
      setLocalError(cropError instanceof Error ? cropError.message : 'Gagal menyiapkan gambar.');
    } finally {
      setExporting(false);
    }
  }

  const adjustmentsDirty = zoom !== MIN_ZOOM || position.x !== 0.5 || position.y !== 0.5;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-crop-dialog-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !working) {
          onCancel();
        }
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Crop className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="image-crop-dialog-title" className="text-lg font-semibold text-slate-900">
                {spec.title}
              </h2>
              <p className="mt-1 text-sm leading-5 text-slate-500">
                {availableRatios
                  ? 'Pilih rasio, seret gambar untuk mengatur posisi, dan gunakan zoom untuk menyesuaikan hasil.'
                  : 'Seret gambar untuk mengatur posisi dan gunakan zoom untuk menyesuaikan hasil.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={working}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Tutup"
          >
            <X className="size-4" />
          </button>
        </div>

        {displayError ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {displayError}
          </p>
        ) : null}

        {availableRatios ? (
          <div className="mt-4">
            <p className="text-sm font-medium text-slate-700">Rasio poster</p>
            <div
              className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5"
              role="group"
              aria-label="Pilih rasio poster"
            >
              {availableRatios.map((option) => {
                const isSelected = option.id === activeRatio?.id;

                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => selectRatio(option.id)}
                    disabled={!canAdjust}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex flex-col items-center rounded-lg border px-2 py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                      isSelected
                        ? 'border-brand-500 bg-brand-50 text-brand-700 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                    )}
                  >
                    <span className="font-semibold">
                      {aspectRatioLabel(option.width, option.height)}
                    </span>
                    <span className="mt-0.5 text-[11px] opacity-80">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="brand">Rasio {ratioLabel}</Badge>
          <span className="text-xs text-slate-500">
            Ukuran hasil {activeSpec.width} × {activeSpec.height} piksel
          </span>
        </div>

        <div className="mt-4 flex justify-center rounded-xl bg-black p-3 sm:p-4">
          <div
            ref={frameRef}
            className={`relative touch-none overflow-hidden rounded-lg ring-1 ring-white/25 ${
              canAdjust ? 'cursor-grab select-none active:cursor-grabbing' : ''
            }`}
            style={{
              aspectRatio: `${activeSpec.width} / ${activeSpec.height}`,
              width: '100%',
              maxWidth: spec.maxPreviewWidth,
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
          >
            {src && dimensions && metrics ? (
              <img
                src={src}
                alt="Pratinjau gambar"
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  width: `${metrics.widthScale * 100}%`,
                  height: `${metrics.heightScale * 100}%`,
                  left: `${-position.x * (metrics.widthScale - 1) * 100}%`,
                  top: `${-position.y * (metrics.heightScale - 1) * 100}%`,
                }}
              />
            ) : loadError ? null : (
              <div className="absolute inset-0 flex items-center justify-center">
                <LoaderCircle className="size-6 animate-spin text-white" aria-hidden="true" />
              </div>
            )}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="image-crop-zoom" className="text-sm font-medium text-slate-700">
              Zoom
            </label>
            <span className="text-xs font-medium tabular-nums text-slate-500">
              {Math.round(zoom * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="h-8 w-8 shrink-0 px-0"
              onClick={() => updateZoom(zoom - STEP_ZOOM)}
              disabled={!canAdjust || zoom <= MIN_ZOOM}
              aria-label="Perkecil gambar"
            >
              <Minus className="size-4" aria-hidden="true" />
            </Button>
            <input
              id="image-crop-zoom"
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onChange={(event) => updateZoom(Number(event.target.value))}
              disabled={!canAdjust}
              className="h-2 w-full accent-brand-600"
            />
            <Button
              variant="secondary"
              size="sm"
              className="h-8 w-8 shrink-0 px-0"
              onClick={() => updateZoom(zoom + STEP_ZOOM)}
              disabled={!canAdjust || zoom >= MAX_ZOOM}
              aria-label="Perbesar gambar"
            >
              <Plus className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Area di dalam bingkai akan disimpan sesuai rasio yang ditentukan.
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={resetAdjustments}
              disabled={!canAdjust || !adjustmentsDirty}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Reset
            </Button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={working}>
            Batal
          </Button>
          <Button onClick={() => void handleConfirm()} disabled={!canAdjust || Boolean(loadError)}>
            {working ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            {working ? 'Menyimpan...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
