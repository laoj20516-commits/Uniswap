import { uniswapUrls } from 'uniswap/src/constants/urls'
import { createApiClient } from 'uniswap/src/data/apiClients/createApiClient'
import {
  SignedRequestParams,
  createSignedRequestBody,
  createSignedRequestParams,
} from 'uniswap/src/data/utils'
import {
  UnitagAddressRequest,
  UnitagAddressResponse,
  UnitagAddressesRequest,
  UnitagAddressesResponse,
  UnitagChangeUsernameRequestBody,
  UnitagClaimEligibilityRequest,
  UnitagClaimEligibilityResponse,
  UnitagClaimUsernameRequestBody,
  UnitagDeleteUsernameRequestBody,
  UnitagGetAvatarUploadUrlResponse,
  UnitagResponse,
  UnitagUpdateMetadataRequestBody,
  UnitagUpdateMetadataResponse,
  UnitagUsernameRequest,
  UnitagUsernameResponse,
} from 'uniswap/src/features/unitags/types'

const UnitagsApiClient = createApiClient(uniswapUrls.unitagsApiUrl)

/** Fail-fast vs Trading API’s longer client timeout — availability checks should retry quickly. */
const UNITAGS_USERNAME_REQUEST_TIMEOUT_MS = 8_000

export async function fetchUsername(
  params: UnitagUsernameRequest,
  signal?: AbortSignal,
): Promise<UnitagUsernameResponse> {
  return (
    await UnitagsApiClient.get<UnitagUsernameResponse>('username', {
      params,
      signal,
      timeout: UNITAGS_USERNAME_REQUEST_TIMEOUT_MS,
    })
  ).data
}

export async function fetchAddress(params: UnitagAddressRequest): Promise<UnitagAddressResponse> {
  return (await UnitagsApiClient.get<UnitagAddressResponse>('address', { params })).data
}

export async function fetchUnitagsByAddresses({
  addresses,
}: UnitagAddressesRequest): Promise<UnitagAddressesResponse> {
  return (
    await UnitagsApiClient.get<UnitagAddressesResponse>(
      `addresses?addresses=${encodeURIComponent(addresses.join(','))}`,
    )
  ).data
}

export async function fetchClaimEligibility(
  params: UnitagClaimEligibilityRequest,
): Promise<UnitagClaimEligibilityResponse> {
  return (
    await UnitagsApiClient.get<UnitagClaimEligibilityResponse>('claim/eligibility', { params })
  ).data
}

// Post requests with signature authentication
export async function claimUnitag({
  data,
  address,
  signMessage,
}: SignedRequestParams<UnitagClaimUsernameRequestBody>): Promise<UnitagResponse> {
  const { requestBody, signature } = await createSignedRequestBody<UnitagClaimUsernameRequestBody>({
    data,
    address,
    signMessage,
  })

  // axios.post(url, data, config) — body is arg2, headers belong in config (arg3).
  // Passing `{ data, headers }` as arg2 put x-uni-sig inside the JSON body, so gateways
  // never saw the HTTP signature header.
  return (
    await UnitagsApiClient.post<UnitagResponse>('username', requestBody, {
      headers: {
        'x-uni-sig': signature,
      },
    })
  ).data as UnitagResponse
}

export async function updateUnitagMetadata({
  username,
  data,
  address,
  signMessage,
}: {
  username: string
} & SignedRequestParams<UnitagUpdateMetadataRequestBody>): Promise<UnitagUpdateMetadataResponse> {
  const { requestBody, signature } = await createSignedRequestBody<UnitagUpdateMetadataRequestBody>(
    {
      data,
      address,
      signMessage,
    },
  )

  return (
    await UnitagsApiClient.put<UnitagUpdateMetadataResponse>(`username/${username}/metadata`, requestBody, {
      headers: {
        'x-uni-sig': signature,
      },
    })
  ).data as UnitagUpdateMetadataResponse
}

export async function changeUnitag({
  data,
  address,
  signMessage,
}: SignedRequestParams<UnitagChangeUsernameRequestBody>): Promise<UnitagResponse> {
  const { requestBody, signature } = await createSignedRequestBody<UnitagChangeUsernameRequestBody>(
    {
      data,
      address,
      signMessage,
    },
  )

  return (
    await UnitagsApiClient.post<UnitagResponse>('username/change', requestBody, {
      headers: {
        'x-uni-sig': signature,
      },
    })
  ).data as UnitagResponse
}

export async function deleteUnitag({
  data,
  address,
  signMessage,
}: SignedRequestParams<UnitagDeleteUsernameRequestBody>): Promise<UnitagResponse> {
  const { requestBody, signature } = await createSignedRequestBody<UnitagDeleteUsernameRequestBody>(
    {
      data,
      address,
      signMessage,
    },
  )

  // axios.delete(url, config) — body + headers both live on the config object.
  return (
    await UnitagsApiClient.delete<UnitagResponse>('username', {
      data: requestBody,
      headers: {
        'x-uni-sig': signature,
      },
    })
  ).data as UnitagResponse
}

export async function getUnitagAvatarUploadUrl({
  data,
  address,
  signMessage,
}: SignedRequestParams<{ username: string }>): Promise<UnitagGetAvatarUploadUrlResponse> {
  const { requestParams, signature } = await createSignedRequestParams<{
    username: string
  }>({ data, address, signMessage })

  return (
    await UnitagsApiClient.get<UnitagGetAvatarUploadUrlResponse>('username/avatar-upload-url', {
      params: requestParams,
      headers: {
        'x-uni-sig': signature,
      },
    })
  ).data
}
