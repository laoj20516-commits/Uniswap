import { MetaTagInjector } from '../components/metaTagInjector'
import { StripMetaTags } from '../components/stripMetaTags'
import { Data } from './cache'
import { getRequest } from './getRequest'

export async function transformResponse(
  request: Request,
  response: Response,
  data: (() => Promise<Data | undefined>) | Data | undefined,
) {
  try {
    if (typeof data === 'function') {
      data = await getRequest(request.url, data, (data): data is Data => true)
    }
    if (data) {
      return new HTMLRewriter()
        .on(StripMetaTags.SELECTOR, new StripMetaTags('descriptionOnly'))
        .on(MetaTagInjector.SELECTOR, new MetaTagInjector(data, request))
        .transform(response)
    } else {
      return new HTMLRewriter()
        .on(StripMetaTags.SELECTOR, new StripMetaTags('allOgTwitter'))
        .transform(response)
    }
  } catch (e) {
    return response
  }
}
