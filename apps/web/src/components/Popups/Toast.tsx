import { POPUP_MAX_WIDTH } from 'components/Popups/constants'
import * as React from 'react'
import { Flex, Text, TouchableArea, useShadowPropsMedium } from 'ui/src'
import { X } from 'ui/src/components/icons/X'

type ToastProps = {
  children: React.ReactNode
  className?: string
  onPress?: () => void
  testID?: string
}

type ToastIconProps = {
  children: React.ReactNode
}

type ToastContentProps = {
  children: React.ReactNode
}

type ToastTitleProps = {
  children: React.ReactNode
}

type ToastDescriptionProps = {
  children: React.ReactNode
}

type ToastActionProps = {
  children: React.ReactNode
  onPress: () => void
}

type ToastCloseProps = {
  onPress: () => void
}

export const Toast = Object.assign(ToastRoot, {
  Icon: ToastIcon,
  Content: ToastContent,
  Title: ToastTitle,
  Description: ToastDescription,
  Action: ToastAction,
  Close: ToastClose,
})

function ToastRoot({ children, onPress, className, testID }: ToastProps): JSX.Element {
  const shadowProps = useShadowPropsMedium()
  return (
    <Flex
      role="status"
      className={className}
      testID={testID}
      maxWidth={POPUP_MAX_WIDTH}
      width="100%"
    >
      <Flex
        row
        alignItems="flex-start"
        animation="300ms"
        backgroundColor="$surface1"
        borderColor="$surface3"
        borderRadius="$rounded16"
        borderWidth="$spacing1"
        justifyContent="space-between"
        left={0}
        mx={0}
        {...shadowProps}
        position="relative"
        width="100%"
        maxWidth={POPUP_MAX_WIDTH}
        opacity={1}
        $sm={{ width: 'max-content', mx: 'auto' }}
      >
        <TouchableArea onPress={onPress} flexShrink={1} width="100%">
          <Flex row alignItems="center" gap={20} flexShrink={1} p="$spacing16">
            {children}
          </Flex>
        </TouchableArea>
      </Flex>
    </Flex>
  )
}

function ToastIcon({ children }: ToastIconProps): JSX.Element {
  return <>{children}</>
}

function ToastContent({ children }: ToastContentProps): JSX.Element {
  return (
    <Flex flexDirection="column" gap={4} flexShrink={1}>
      {children}
    </Flex>
  )
}

function ToastTitle({ children }: ToastTitleProps): JSX.Element {
  return <Text variant="subheading2">{children}</Text>
}

function ToastDescription({ children }: ToastDescriptionProps): JSX.Element {
  return (
    <Text variant="body3" color="$neutral2" flexShrink={1}>
      {children}
    </Text>
  )
}

function ToastAction({ children, onPress }: ToastActionProps): JSX.Element {
  // Match ToastClose: Action sits inside the root TouchableArea. Without stopPropagation,
  // MismatchToastItem (root onPress === Action onPress) fires learn-more + dismiss twice.
  // Upstream main only stops propagation on Close; extend the same pattern here.
  return (
    <Text
      variant="body3"
      color="$accent1"
      onPress={(e) => {
        e.stopPropagation()
        onPress()
      }}
    >
      {children}
    </Text>
  )
}

function ToastClose({ onPress }: ToastCloseProps): JSX.Element {
  return (
    <TouchableArea
      aria-label="Close"
      onPress={(e) => {
        e.stopPropagation()
        onPress()
      }}
    >
      <X color="$neutral2" size={16} ml="$spacing8" />
    </TouchableArea>
  )
}
