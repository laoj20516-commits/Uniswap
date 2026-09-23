import type {
  Callback,
  ImageLibraryOptions,
  ImagePickerResponse,
} from 'react-native-image-picker/src/types'
import { PlatformSplitStubError } from 'utilities/src/errors'

export type { ImageLibraryOptions }

/** Resolved to `.native` / `.web` by Metro and extension webpack; TypeScript falls back here. */
export function launchImageLibrary(
  _options: ImageLibraryOptions,
  _callback?: Callback,
): Promise<ImagePickerResponse> {
  return Promise.reject(new PlatformSplitStubError('launchImageLibrary'))
}
