import type { Preview } from '@storybook/react'
import { Provider } from 'react-redux'
import store from 'state'
import { ReactRouterUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { TamaguiProvider } from '../src/theme/tamaguiProvider'
import Web3Provider from '../src/components/Web3Provider'
import { ConnectionProvider } from 'hooks/useConnect'

import '@reach/dialog/styles.css'
import { MemoryRouter } from 'react-router-dom'
import '../src/global.css'
import '../src/polyfills'

const preview: Preview = {
  decorators: [
    (Story) => (
      <MemoryRouter>
        <ReactRouterUrlProvider>
          <Provider store={store}>
            <Web3Provider>
              <TamaguiProvider>
                <ConnectionProvider>
                <Story />
                </ConnectionProvider>
              </TamaguiProvider>
            </Web3Provider>
          </Provider>
        </ReactRouterUrlProvider>
      </MemoryRouter>
    ),
  ],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
}

export default preview
