export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function readFileAsBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Failed to read file contents."));
        return;
      }
      const commaIndex = result.indexOf(",");
      const base64 = commaIndex >= 0 ? result.slice(commaIndex + 1) : result;
      resolve({ base64, dataUrl: result });
    };
    reader.onerror = () => {
      reject(new Error(`Unable to read "${file.name}". Please check file permissions.`));
    };
    reader.readAsDataURL(file);
  });
}

export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB pre-compression

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

export function validatePdfFile(file: File): string | null {
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) {
    return `"${file.name}" is not a PDF file. Please upload a component datasheet with a .pdf extension.`;
  }
  if (file.size > MAX_PDF_BYTES) {
    return `"${file.name}" (${formatBytes(file.size)}) exceeds the 20 MB datasheet limit.`;
  }
  if (file.size === 0) {
    return `"${file.name}" appears to be empty.`;
  }
  return null;
}

export function validateImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasValidExt =
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp");
  if (!ALLOWED_IMAGE_TYPES.has(file.type) && !hasValidExt) {
    return `"${file.name}" is unsupported. Please upload a .png, .jpg, or .webp breadboard photograph.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `"${file.name}" (${formatBytes(file.size)}) exceeds the 25 MB image limit.`;
  }
  if (file.size === 0) {
    return `"${file.name}" appears to be empty.`;
  }
  return null;
}

export async function compressBreadboardImage(
  file: File,
  maxWidth = 1600,
  quality = 0.85
): Promise<{
  base64: string;
  dataUrl: string;
  mimeType: string;
  size: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode "${file.name}".`));
      el.src = objectUrl;
    });

    const needsResize = img.width > maxWidth;
    const scale = needsResize ? maxWidth / img.width : 1;
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      const fallback = await readFileAsBase64(file);
      return {
        ...fallback,
        mimeType: file.type || "image/jpeg",
        size: file.size,
      };
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const jpegDataUrl = canvas.toDataURL("image/jpeg", quality);
    const commaIndex = jpegDataUrl.indexOf(",");
    const base64 = commaIndex >= 0 ? jpegDataUrl.slice(commaIndex + 1) : jpegDataUrl;
    const approxBytes = Math.round((base64.length * 3) / 4);

    // If original was already a small JPEG under maxWidth and smaller than re-encoded, keep original
    if (!needsResize && file.type === "image/jpeg" && file.size <= approxBytes) {
      const original = await readFileAsBase64(file);
      return {
        ...original,
        mimeType: "image/jpeg",
        size: file.size,
      };
    }

    return {
      base64,
      dataUrl: jpegDataUrl,
      mimeType: "image/jpeg",
      size: approxBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
