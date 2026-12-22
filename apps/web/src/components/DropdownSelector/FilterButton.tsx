import { Flex, styled } from 'ui/src'

const FilterButton = styled(Flex, {
  row: true,
  height: '100%',
  backgroundColor: '$surface1',
  m: 0,
  p: '$spacing2',
  pr: 6,
  pl: 14,
  borderRadius: '$rounded12',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: '$surface3',
  cursor: 'pointer',
  userSelect: 'none',
  hoverStyle: {
    backgroundColor: '$surface2',
  },
  focusStyle: {
    backgroundColor: '$surface2',
  },
  variants: {
    active: {
      true: {
        backgroundColor: '$surface2',
        focusStyle: {
          backgroundColor: '$surface2',
        },
      },
    },
  } as const,
})

export default FilterButton
