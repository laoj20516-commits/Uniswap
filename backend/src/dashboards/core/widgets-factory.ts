import type { Widget } from './model/widget.js'

export interface WidgetsFactory {
  generateWidgets(): Widget[]
}
