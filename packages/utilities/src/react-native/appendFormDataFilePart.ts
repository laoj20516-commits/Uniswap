/** File part shape accepted by React Native `FormData.append` (not DOM `Blob`). */
export type ReactNativeFormDataFilePart = {
  uri: string
  type: string
  name: string
}

/**
 * Appends a local file URI to React Native `FormData`. DOM typings only allow `Blob | string`;
 * RN accepts `{ uri, type, name }` at runtime.
 */
export function appendFormDataFilePart(
  formData: FormData,
  fieldName: string,
  part: ReactNativeFormDataFilePart,
): void {
  // @ts-expect-error React Native FormData file part is not a DOM Blob.
  formData.append(fieldName, part)
}
