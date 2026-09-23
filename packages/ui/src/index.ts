/** Load Tamagui config + `declare module 'tamagui'` augmentation before any `tamagui` re-exports (avoids broken style props when subpaths skip this barrel). */
import 'ui/src/tamagui.config'

export { RemoveScroll } from 'ui/src/components/RemoveScroll/RemoveScroll'
export type { RemoveScrollProps } from 'ui/src/components/RemoveScroll/RemoveScroll'
export {
  Accordion,
  Anchor,
  Avatar,
  Circle,
  Image,
  ListItem,
  Main,
  Nav,
  Paragraph,
  Popover,
  RadioGroup,
  ScrollView,
  Select,
  Sheet,
  Spacer,
  Square,
  Tabs,
  TamaguiProvider,
  Theme,
  View,
  VisuallyHidden,
  XStack,
  YGroup,
  YStack,
  ZStack,
  createTamagui,
  getToken,
  getTokenValue,
  isTouchable,
  isWeb,
  useComposedRefs,
  useIsTouchDevice,
  usePropsAndStyle,
  useWindowDimensions,
} from 'tamagui'
export type {
  Adapt,
  AnchorProps,
  CircleProps,
  ColorTokens,
  GetProps,
  GetRef,
  GetThemeValueForKey,
  ImageProps,
  PopperProps,
  SpaceTokens,
  TabLayout,
  TabsTabProps,
  TamaguiElement,
  TamaguiProviderProps,
  TextStyle,
  ThemeKeys,
  ThemeName,
  Tokens,
  ViewProps,
  XStackProps,
  YStackProps,
  ZStackProps,
} from 'tamagui'
export { LinearGradient } from 'tamagui/linear-gradient'
export * from 'ui/src/animations'
export { Button } from './components/buttons/Button/Button'
export type { ButtonEmphasis, ButtonProps, ButtonVariant } from './components/buttons/Button/types'
export { DropdownButton } from './components/buttons/DropdownButton/DropdownButton'
export type { DropdownButtonProps } from './components/buttons/DropdownButton/types'
export { IconButton, type IconButtonProps } from './components/buttons/IconButton/IconButton'
export * from './components/buttons/PlusMinusButton'
export * from './components/checkbox'
export * from './components/dropdownMenuSheet/DropdownMenuSheetItem'
export type { GeneratedIcon, IconProps } from './components/factories/createIcon'
export * from './components/InlineCard/InlineCard'
export { Input, inputStyles } from './components/input/Input'
export type { InputProps } from './components/input/Input'
export { TextInput } from './components/input/TextInput'
export type { TextInputProps } from './components/input/TextInput'
export * from './components/input/utils'
export {
  Flex,
  FlexReanimated,
  Inset,
  Separator,
  flexStyles,
  type FlexAnimateEnterExitKey,
  type FlexAnimateEnterKey,
  type FlexAnimateExitKey,
  type FlexProps,
} from './components/layout'
export {
  AdaptiveWebModal,
  ModalCloseIcon,
  WebBottomSheet,
  type AdaptiveWebModalProps,
} from './components/modal/AdaptiveWebModal'
export { useWebSheetMountGate } from './components/modal/useWebSheetMountGate'
export { AdaptiveWebPopoverContent } from './components/popover/AdaptiveWebPopoverContent'
export { QRCodeDisplay } from './components/QRCode/QRCodeDisplay'
export * from './components/radio/Radio'
export * from './components/SegmentedControl/SegmentedControl'
export { ClickableWithinGesture } from './components/swipeablecards/ClickableWithinGesture'
export { SwipeableCardStack } from './components/swipeablecards/SwipeableCardStack'
export { Switch } from './components/switch/Switch'
export { type SwitchProps } from './components/switch/types'
export * from './components/text'
export { Tooltip } from './components/tooltip/Tooltip'
export * from './components/touchable'
export { Unicon } from './components/Unicon'
export * from './components/Unicon/utils'
export * from './components/UniversalImage/types'
export * from './components/UniversalImage/UniversalImage'
export * from './components/UniversalImage/utils'
export { MobileDeviceHeight } from './hooks/constants'
export { useIsDarkMode } from './hooks/useIsDarkMode'
export { useIsShortMobileDevice } from './hooks/useIsShortMobileDevice'
export { useSporeColors, type DynamicColor } from './hooks/useSporeColors'
export { AnimatePresence } from './tamagui/animatePresence'
export { Portal } from './tamagui/portal'
export { styled } from './tamagui/styled'
export { useMedia } from './tamagui/useMedia'

// Theme
export * from './styles/ScrollbarStyles'
export * from './theme/shadows'
export * from './utils/coalesceTestIdProps'
export * from './utils/colors'
export * from './utils/resolveHostTestableFrameAnimation'
export * from './utils/tamagui'

// Loaders
export * from './loading/FlexLoader'
export * from './loading/Loader'
export * from './loading/NftCardLoader'
export * from './loading/Shine'
export * from './loading/Skeleton'
export * from './loading/SpinningLoader'
export * from './loading/TransactionLoader'
