import jsQR from 'jsqr';

function tryDecodeCanvas(img: HTMLImageElement, targetMax: number, padding: number): string | null {
  const scale =
    Math.max(img.width, img.height) > targetMax
      ? targetMax / Math.max(img.width, img.height)
      : 1;
  const drawW = Math.max(1, Math.round(img.width * scale));
  const drawH = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = drawW + padding * 2;
  canvas.height = drawH + padding * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, padding, padding, drawW, drawH);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data?.trim() || null;
}

export function decodeQrFromImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const attempts: Array<[number, number]> = [
          [1200, 16],
          [800, 24],
          [520, 20],
          [1600, 32],
        ];
        for (const [maxDim, pad] of attempts) {
          const decoded = tryDecodeCanvas(img, maxDim, pad);
          if (decoded) {
            resolve(decoded);
            return;
          }
        }
        reject(
          new Error(
            'Could not read QR code from this image. Please upload a clearer cropped screenshot of the QR code.',
          ),
        );
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
