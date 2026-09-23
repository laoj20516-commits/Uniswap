import type { ComponentType } from 'react'

const uniswapUiIconComponents = new WeakSet<ComponentType>()

/** Marks `createIcon` outputs so `TouchableArea` can inject Tamagui style props safely. */
export function markUniswapUiIcon<T>(component: T): T {
  if (component != null && (typeof component === 'function' || typeof component === 'object')) {
    uniswapUiIconComponents.add(component as ComponentType)
  }
  return component
}

export function isUniswapUiIconComponent(type: unknown): type is ComponentType {
  if (type == null || (typeof type !== 'function' && typeof type !== 'object')) {
    return false
  }
  return uniswapUiIconComponents.has(type as ComponentType)
}
