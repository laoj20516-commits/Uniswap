import { SendContextType } from 'state/send/SendContext'

export function withSendContextDefaults(
  context: Partial<SendContextType> & Pick<SendContextType, 'sendState' | 'derivedSendInfo' | 'setSendState'>,
): SendContextType {
  return {
    ...context,
    sendState: context.sendState,
    derivedSendInfo: context.derivedSendInfo,
    setSendState: context.setSendState,
  }
}
