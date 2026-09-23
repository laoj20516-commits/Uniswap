import { FlashList } from '@shopify/flash-list'
import { render } from '@testing-library/react-native'
import { Text } from 'react-native'
import {
  AnimatedBottomSheetFlashList,
  AnimatedFlashList,
} from 'ui/src/components/AnimatedFlashList/AnimatedFlashList'

type Row = { id: string; label: string }

const ROWS: Row[] = [
  { id: '1', label: 'row-1' },
  { id: '2', label: 'row-2' },
]

describe('AnimatedFlashList', () => {
  it('mounts FlashList with data for AnimatedFlashList', () => {
    const { UNSAFE_getByType } = render(
      <AnimatedFlashList<Row>
        data={ROWS}
        estimatedItemSize={64}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <Text>{item.label}</Text>}
      />,
    )

    const flashList = UNSAFE_getByType(FlashList)
    expect(flashList.props.data).toEqual(ROWS)
  })

  it('mounts FlashList with data for AnimatedBottomSheetFlashList outside sheet context', () => {
    const { UNSAFE_getByType } = render(
      <AnimatedBottomSheetFlashList<Row>
        data={ROWS}
        estimatedItemSize={64}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <Text>{item.label}</Text>}
      />,
    )

    const flashList = UNSAFE_getByType(FlashList)
    expect(flashList.props.data).toEqual(ROWS)
  })
})
