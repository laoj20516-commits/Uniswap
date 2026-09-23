import {
  InterfaceElementName,
  InterfaceEventName,
  InterfaceSectionName,
} from 'uniswap/src/features/telemetry/events'
import { ScrollBarStyles } from 'components/Common/styles'
import { NavIcon } from 'components/NavBar/NavIcon'
import { SearchBarDropdown } from 'components/NavBar/SearchBar/SearchBarDropdown'
import { SearchModal } from 'components/NavBar/SearchBar/SearchModal'
import { useSearchTokensGql } from 'graphql/data/SearchTokens'
import useDebounce from 'hooks/useDebounce'
import { useModalState } from 'hooks/useModalState'
import styledLib, { css, useTheme } from 'lib/styled-components'
import { PropsWithChildren, useCallback, useEffect, useRef, useState } from 'react'
import { Search } from 'react-feather'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { useIsSearchBarVisible } from 'components/NavBar/SearchBar/useIsSearchBarVisible'
import { Input, Text, TouchableArea, XStack } from 'ui/src'
import { CloseIconWithHover } from 'ui/src/components/icons/CloseIconWithHover'
import { breakpoints, zIndexes } from 'ui/src/theme'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { isE2eTraceCollectorEnabled } from 'tracing/e2eTraceCollector'
import { publishUniversalSearchUiDiagnostic } from 'tracing/playwrightUniversalSearchDiagnostic'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { KeyAction } from 'utilities/src/device/keyboard/types'
import { useKeyDown } from 'utilities/src/device/keyboard/useKeyDown'
import { useOnClickOutside } from 'utilities/src/react/hooks'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'

const NAV_SEARCH_MAX_WIDTH = '400px'
const NAV_SEARCH_MIN_WIDTH = '280px'

const Anchor = styledLib.div<{ $fullScreen: boolean }>`
  align-items: flex-start;
  height: 42px;
  position: ${({ $fullScreen }) => ($fullScreen ? 'static' : 'relative')};
  ${({ $fullScreen }) => $fullScreen && `z-index: ${zIndexes.modal}`};
`
const FullScreenSearchContainer = css`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100vw;
  height: 100vh;
  max-height: none;
  z-index: ${zIndexes.modal};
`
const CollapsedSearchContainer = css`
  position: absolute;
  top: 0;
  right: 0;
`
const SearchContainer = styledLib.div<{
  $isOpen: boolean
  $collapsed: boolean
  $maxHeight?: string
  $isDropdown: boolean
  $fullScreen: boolean
}>`
  display: grid;
  grid-template-columns: 1fr;
  grid-template-rows: auto 1fr;
  grid-template-areas: 'input' 'dropdown';
  max-height: ${({ $maxHeight }) => $maxHeight || '100vh'};
  z-index: ${zIndexes.dropdown};

  ${({ $isOpen, $collapsed, $fullScreen }) => {
    if ($fullScreen && $isOpen) {
      return FullScreenSearchContainer
    }
    return $collapsed && CollapsedSearchContainer
  }}
`
const KeyShortcut = styledLib.div`
  background-color: ${({ theme }) => theme.surface3};
  color: ${({ theme }) => theme.neutral2};
  padding: 0px 8px;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 535;
  line-height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.6;
  backdrop-filter: blur(60px);
`
type NavSearchInputProps = PropsWithChildren<{
  isOpen: boolean
  fullScreen: boolean
  'data-testid'?: string
}>

function NavSearchInput({ isOpen, fullScreen, children, 'data-testid': dataTestId }: NavSearchInputProps) {
  return (
    <XStack
      alignItems="center"
      justifyContent="center"
      minWidth={NAV_SEARCH_MIN_WIDTH}
      maxWidth={fullScreen ? '100%' : NAV_SEARCH_MAX_WIDTH}
      width="100vw"
      px="$spacing16"
      py="$spacing8"
      borderRadius={fullScreen ? 0 : '$rounded20'}
      height={fullScreen ? 64 : 40}
      gap={fullScreen ? '$gap8' : '$gap4'}
      borderWidth={fullScreen ? 0 : 1}
      borderColor="$surface3"
      backgroundColor={isOpen ? '$surface1' : '$surface2'}
      hoverStyle={isOpen ? undefined : { backgroundColor: '$surface1Hovered' }}
      borderBottomLeftRadius={isOpen && !fullScreen ? 0 : undefined}
      borderBottomRightRadius={isOpen && !fullScreen ? 0 : undefined}
      borderBottomWidth={isOpen && !fullScreen ? 1 : undefined}
      borderBottomColor={isOpen && !fullScreen ? 'transparent' : undefined}
      $xs={{ borderWidth: 0 }}
      style={{ gridArea: 'input' }}
      {...(dataTestId ? { 'data-testid': dataTestId } : {})}
    >
      {children}
    </XStack>
  )
}
const OpenSearchDropdown = css`
  border-top-left-radius: 0;
  border-top-right-radius: 0;
  border-top-width: 0;
`
const FullScreenSearchDropdown = css`
  border: none;
  border-radius: 0;
`
const SearchBarDropdownContainer = styledLib.div<{ $isOpen: boolean; $fullScreen: boolean }>`
  grid-area: dropdown;
  background-color: ${({ theme }) => theme.surface1};
  border: 1px solid ${({ theme }) => theme.surface3};
  border-radius: 20px;
  max-height: 100%;
  overflow-y: auto;
  ${({ $isOpen }) => $isOpen && OpenSearchDropdown}
  ${({ $fullScreen }) => $fullScreen && FullScreenSearchDropdown}
  @media screen and (max-width: ${breakpoints.sm}px) {
    border: none;
  }
  ${ScrollBarStyles}
`
const SearchIcon = styledLib.div`
  width: 20px;
  height: 20px;
`

export const SearchBar = ({
  maxHeight,
  isDropdown = true,
  fullScreen = false,
}: {
  maxHeight?: string
  isDropdown?: boolean
  fullScreen?: boolean
}) => {
  const searchRevampEnabled = useFeatureFlag(FeatureFlags.SearchRevamp)
  const poolSearchEnabled = useFeatureFlag(FeatureFlags.PoolSearch)

  const [isOpen, setOpen] = useState<boolean>(false)
  const [searchValue, setSearchValue] = useState<string>('')
  const debouncedSearchValue = useDebounce(searchValue, 300)
  const searchRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<any>(null)
  const { pathname } = useLocation()
  // Production closed loop: same `(min-width: 1560px)` gate as upstream Navbar/SearchBar.
  const isNavSearchInputVisible = useIsSearchBarVisible()
  const theme = useTheme()
  const { t } = useTranslation() // subscribe to locale changes

  const {
    isOpen: isModalOpen,
    closeModal: closeSearchModal,
    openModal: openSearchModal,
  } = useModalState(ModalName.Search)

  const toggleOpen = useCallback(() => {
    if (!searchRevampEnabled) {
      setOpen((prev) => !prev)
      if (fullScreen) {
        // disable body scroll on fullScreen search (was triggering the animation to hide the nav and affecting the search modal. Alternative option would be to create a separate search modal that is not a child of the nav component)
        document.body.style.overflow = !isOpen ? 'hidden' : 'scroll'
      }
    }
  }, [searchRevampEnabled, isOpen, fullScreen])

  useOnClickOutside(searchRef, () => !searchRevampEnabled && isOpen && toggleOpen())

  useKeyDown({
    callback: searchRevampEnabled ? openSearchModal : toggleOpen,
    keys: ['/'],
    disabled: searchRevampEnabled ? isModalOpen : isOpen,
    preventDefault: searchRevampEnabled ? !isModalOpen : !isOpen,
    keyAction: KeyAction.UP,
    shouldTriggerInInput: true,
  })
  useKeyDown({
    callback: searchRevampEnabled ? closeSearchModal : toggleOpen,
    keys: ['Escape'],
    keyAction: KeyAction.UP,
    disabled: searchRevampEnabled ? !isModalOpen : !isOpen,
    preventDefault: true,
    shouldTriggerInInput: true,
  })

  const {
    data: tokens,
    loading: tokensAreLoading,
    error: tokensError,
    rawSearchTokensCount,
    querySkipped,
    searchRevampEnabled: searchRevampFromHook,
  } = useSearchTokensGql(debouncedSearchValue)
  const reducedTokens = tokens?.slice(0, 8) ?? []

  useEffect(() => {
    if (!isE2eTraceCollectorEnabled()) {
      return
    }
    publishUniversalSearchUiDiagnostic({
      searchRevampEnabled: searchRevampFromHook,
      legacySearchOpen: isOpen,
      searchValue,
      debouncedSearchQuery: debouncedSearchValue,
      hasInput: debouncedSearchValue.length > 0,
      tokensLoading: tokensAreLoading,
      rawSearchTokensCount,
      filteredSearchTokensCount: reducedTokens.length,
      apolloError: tokensError?.message ?? null,
      querySkipped,
    })
  }, [
    searchRevampFromHook,
    isOpen,
    searchValue,
    debouncedSearchValue,
    tokensAreLoading,
    rawSearchTokensCount,
    reducedTokens.length,
    tokensError?.message,
    querySkipped,
  ])

  // clear searchbar when changing pages
  useEffect(() => {
    setSearchValue('')
  }, [pathname])

  // auto set cursor when searchbar is opened
  useEffect(() => {
    if (isOpen && !searchRevampEnabled) {
      inputRef.current?.focus()
    }
  }, [isOpen, searchRevampEnabled])

  const trace = useTrace({ section: InterfaceSectionName.NAVBAR_SEARCH })

  const placeholderText = poolSearchEnabled
    ? t('search.input.placeholder')
    : t('tokens.selector.search.placeholder')

  if (searchRevampEnabled) {
    return (
      <Trace section={InterfaceSectionName.NAVBAR_SEARCH}>
        <SearchModal />
        {isNavSearchInputVisible ? (
          <TouchableArea
            onPress={openSearchModal}
            data-testid={TestID.NavSearchInput}
            width={NAV_SEARCH_MIN_WIDTH}
          >
            <XStack
              backgroundColor="$surface2"
              borderWidth={1}
              borderColor="$surface3"
              py="$spacing8"
              px="$spacing16"
              borderRadius="$rounded20"
              height={40}
              alignItems="center"
              justifyContent="space-between"
              hoverStyle={{
                backgroundColor: '$surface1Hovered',
              }}
            >
              <XStack gap="$spacing12">
                <SearchIcon data-cy="nav-search-icon">
                  <Search width="20px" height="20px" color={theme.neutral2} />
                </SearchIcon>
                <Trace
                  logFocus
                  eventOnTrigger={InterfaceEventName.NAVBAR_SEARCH_SELECTED}
                  element={InterfaceElementName.NAVBAR_SEARCH_INPUT}
                  properties={{ ...trace }}
                >
                  <Text fontWeight="$book" color="$neutral2" textAlign="left">
                    {placeholderText}
                  </Text>
                </Trace>
              </XStack>
              <KeyShortcut>/</KeyShortcut>
            </XStack>
          </TouchableArea>
        ) : (
          <NavIcon onClick={openSearchModal} label={placeholderText}>
            <SearchIcon data-cy="nav-search-icon">
              <Search width="20px" height="20px" color={theme.neutral2} />
            </SearchIcon>
          </NavIcon>
        )}
      </Trace>
    )
  }

  return (
    <Trace section={InterfaceSectionName.NAVBAR_SEARCH}>
      <Anchor $fullScreen={fullScreen} data-cy="nav-search-container">
        <SearchContainer
          ref={searchRef}
          $isOpen={isOpen}
          $collapsed={!isNavSearchInputVisible}
          $maxHeight={maxHeight}
          $isDropdown={isDropdown}
          $fullScreen={fullScreen}
        >
          {(!!isNavSearchInputVisible || isOpen) && (
            <NavSearchInput isOpen={isOpen} fullScreen={fullScreen} data-testid={TestID.NavSearchInput}>
              <SearchIcon data-cy="nav-search-icon">
                <Search width="20px" height="20px" color={theme.neutral2} />
              </SearchIcon>
              <Trace
                logFocus
                eventOnTrigger={InterfaceEventName.NAVBAR_SEARCH_SELECTED}
                element={InterfaceElementName.NAVBAR_SEARCH_INPUT}
                properties={{ ...trace }}
              >
                <Input
                  ref={inputRef}
                  width="100%"
                  height="100%"
                  fontWeight="$book"
                  backgroundColor="$transparent"
                  placeholder={placeholderText}
                  placeholderTextColor={theme.neutral2}
                  onFocus={() => !isOpen && toggleOpen()}
                  onChange={(event: any) => {
                    !isOpen && toggleOpen()
                    setSearchValue(event.target.value)
                  }}
                  onBlur={() =>
                    sendAnalyticsEvent(InterfaceEventName.NAVBAR_SEARCH_EXITED, {
                      navbar_search_input_text: debouncedSearchValue,
                      hasInput: Boolean(debouncedSearchValue),
                      ...trace,
                    })
                  }
                  value={searchValue}
                />
              </Trace>
              {fullScreen && isOpen && <CloseIconWithHover onClose={toggleOpen} />}
              {!isOpen && <KeyShortcut>/</KeyShortcut>}
            </NavSearchInput>
          )}
          {isOpen && (
            <SearchBarDropdownContainer
              $isOpen={isOpen}
              $fullScreen={fullScreen}
              data-testid="searchbar-dropdown"
            >
              <SearchBarDropdown
                toggleOpen={toggleOpen}
                tokens={reducedTokens}
                queryText={debouncedSearchValue}
                hasInput={debouncedSearchValue.length > 0}
                isLoading={tokensAreLoading}
              />
            </SearchBarDropdownContainer>
          )}
        </SearchContainer>
        {!isNavSearchInputVisible && (
          <NavIcon onClick={toggleOpen} label={placeholderText}>
            <SearchIcon data-cy="nav-search-icon">
              <Search width="20px" height="20px" color={theme.neutral2} />
            </SearchIcon>
          </NavIcon>
        )}
      </Anchor>
    </Trace>
  )
}
