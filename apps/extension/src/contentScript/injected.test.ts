jest.mock('src/background/messagePassing/messageChannels')

describe('injected', () => {
  it('should run without throwing an error', () => {
    // This does not exist in the extension execution environment for content scripts
    Object.defineProperty(document, 'head', { value: undefined, writable: true })

    // Load after mutating document.head so module init sees the content-script shape.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- deferred require after fixture setup
    const injected = require('./injected')
    expect(injected).toBeTruthy()
  })
})
