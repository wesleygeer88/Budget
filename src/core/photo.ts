/** Shrink a photo in the browser before sending it (long side 1280px by default, JPEG), so uploads stay small. */
export async function preparePhoto(file: File, maxSide = 1280, quality = 0.8): Promise<{ media_type: string; data: string; preview: string }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const url = canvas.toDataURL('image/jpeg', quality)
  return { media_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1), preview: url }
}
