// Product photos: made smaller here before upload, and always JPEG, which Instagram accepts.
export const MAX_PHOTOS = 5; // per product, same as the server
export const photoUrl = (id: string) => `/api/v1/photos/${id}`;

const MAX_SIDE = 1440; // sharp on any phone, and well under Instagram's size limit

export async function shrinkPhoto(file: File): Promise<Blob> {
  const unreadable = () => new Error(`${file.name} can't be opened here. Use a JPG or PNG picture.`);
  const picture = await createImageBitmap(file).catch(() => { throw unreadable(); });
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const g = canvas.getContext("2d")!;
  g.fillStyle = "white"; // JPEG has no transparency
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(unreadable())), "image/jpeg", 0.85));
}

export const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
