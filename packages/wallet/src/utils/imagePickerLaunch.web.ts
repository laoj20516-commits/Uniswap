import { imageLibrary } from 'react-native-image-picker/src/platforms/web'
import type {
  Callback,
  ImageLibraryOptions,
  ImagePickerResponse,
} from 'react-native-image-picker/src/types'

export type { ImageLibraryOptions }

/**
 * Web only — import `platforms/web` directly so the bundle never loads the package `index`
 * (it statically imports native TurboModules). `input.files[0]` strict-null fix: Yarn patch
 * `.yarn/patches/react-native-image-picker-npm-7.1.0-badf2ca6cf.patch`.
 */
export function launchImageLibrary(
  options: ImageLibraryOptions,
  callback?: Callback,
): Promise<ImagePickerResponse> {
  return imageLibrary(options, callback)
}
