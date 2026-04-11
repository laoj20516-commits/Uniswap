import { readIsOnboardedFromStorage, readReduxStateFromStorage } from 'src/background/utils/persistedStateUtils'
import { ExtensionState } from 'src/store/extensionReducer'
import { getLogger } from 'utilities/src/logger/logger'

const DEFAULT_INACTIVITY_MINUTES = 60 * 24 // 1 day

type BackgroundState = {
  isOnboarded: boolean
  autoLockEnabled: boolean
  inactivityTimeoutMinutes: number
}

const state: BackgroundState = {
  isOnboarded: false,
  autoLockEnabled: true,
  inactivityTimeoutMinutes: DEFAULT_INACTIVITY_MINUTES,
}

type OnboardingChangedListener = (isOnboarded: boolean) => void
const onboardingChangedListeners: OnboardingChangedListener[] = []

// Allows for multiple init attempts from different sources
let initPromise: Promise<void> | undefined

async function init(): Promise<void> {
  if (!initPromise) {
    initPromise = initInternal()
  }

  return initPromise
}

async function initInternal(): Promise<void> {
  try {
    const reduxState = await readReduxStateFromStorage()

    if (!reduxState) {
      getLogger().debug('backgroundStore.ts', 'initInternal', 'Failed to read redux state from storage')
    }

    await updateFromReduxState(reduxState)
    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName !== 'local') {
        return
      }
      const newReduxState = await readReduxStateFromStorage(changes)
      await updateFromReduxState(newReduxState)
    })
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'backgroundStore.ts',
        function: 'init',
      },
    })
  }
}

async function updateFromReduxState(reduxState: ExtensionState | undefined): Promise<void> {
  if (reduxState) {
    updateIsOnboarded(await readIsOnboardedFromStorage()) // Can replace this with selector after migration is complete
    const ext = reduxState.extensionSettings
    if (ext) {
      state.autoLockEnabled = ext.autoLockEnabled ?? true
      state.inactivityTimeoutMinutes = Math.max(1, ext.inactivityTimeoutMinutes ?? DEFAULT_INACTIVITY_MINUTES)
    }
  }
}

function updateIsOnboarded(isOnboarded: boolean): void {
  if (isOnboarded !== state.isOnboarded) {
    state.isOnboarded = isOnboarded
    onboardingChangedListeners.forEach((listener) => listener(isOnboarded))
  }
}

function addOnboardingChangedListener(listener: OnboardingChangedListener): void {
  onboardingChangedListeners.push(listener)
}

export const backgroundStore = {
  state,
  init,
  addOnboardingChangedListener,
}
