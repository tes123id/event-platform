import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env';
import { AppError } from './app-error';
import { logger } from './logger';

export const MAX_UPLOADED_IMAGE_SIZE = 5 * 1024 * 1024;

const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    return buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/webp') {
    return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  }

  return false;
}

export function imageUploadMiddleware(
  invalidTypeMessage = 'Gambar harus berupa PNG, JPG, atau WebP.',
) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOADED_IMAGE_SIZE },
    fileFilter: (_req, file, callback) => {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
        callback(new AppError(422, 'INVALID_FILE_TYPE', invalidTypeMessage));
        return;
      }

      callback(null, true);
    },
  });
}

export async function storeUploadedImage(options: {
  directory: string;
  filenamePrefix: string;
  file: Express.Multer.File;
  invalidTypeMessage: string;
}): Promise<string> {
  if (options.file.size > MAX_UPLOADED_IMAGE_SIZE) {
    throw new AppError(422, 'FILE_TOO_LARGE', 'Ukuran gambar maksimal 5 MB.');
  }

  const extension = IMAGE_MIME_EXTENSIONS[options.file.mimetype];

  if (!extension || !hasValidImageSignature(options.file.buffer, options.file.mimetype)) {
    throw new AppError(422, 'INVALID_FILE_TYPE', options.invalidTypeMessage);
  }

  const directory = path.resolve(env.UPLOAD_DIR, options.directory);
  const safePrefix = options.filenamePrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'image';
  const filename = `${safePrefix}-${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;

  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, filename), options.file.buffer);

  return `/uploads/${options.directory}/${filename}`;
}

export async function deleteUploadedImage(
  url: string | null | undefined,
  directory: string,
): Promise<void> {
  if (!url || !url.startsWith(`/uploads/${directory}/`)) {
    return;
  }

  const filePath = path.join(path.resolve(env.UPLOAD_DIR, directory), path.basename(url));

  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ err: error, filePath }, 'uploaded_image_delete_failed');
    }
  }
}
