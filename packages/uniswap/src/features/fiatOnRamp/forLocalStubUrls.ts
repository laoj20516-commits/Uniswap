/**
 * Canonical local FOR widget URLs — shared with backend via utilities.
 * Defaults: `/buy` (on-ramp) and `/sell` (off-ramp), matching production redirect paths.
 */
export {
  DEFAULT_FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL,
  DEFAULT_FOR_LOCAL_STUB_WIDGET_URL,
  FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL,
  resolveForLocalStubOffRampWidgetUrl,
  resolveForLocalStubWidgetUrl,
} from 'utilities/src/fiatOnRamp/forLocalStubUrls'
