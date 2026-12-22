/** Read only a file explicitly chosen by the holder. Never decrypts or submits it. */
export async function readChosenV3(file) {
  if (!file || !Number.isInteger(file.size) || file.size <= 0 || file.size > 65536) {
    throw Error('V3_FILE_SIZE_INVALID');
  }
  const text = await file.text();
  if (new TextEncoder().encode(text).length > 65536) throw Error('V3_FILE_SIZE_INVALID');
  return text;
}
