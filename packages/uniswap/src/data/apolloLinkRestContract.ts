import type { ApolloLink } from '@apollo/client'
import type { RestLink } from 'apollo-link-rest'

/**
 * Compile-time production contract for `apollo-link-rest@0.9` + `@apollo/client@3`:
 * official typings declare `class RestLink extends ApolloLink` from `@apollo/client/core`
 * (identical to `@apollo/client`'s {@link ApolloLink}).
 *
 * If this conditional type resolves to `never`, RestLink is no longer assignable to the client
 * link type — fix by aligning package versions, **not** by casting or wrapping `request`.
 *
 * @see https://github.com/apollographql/apollo-link-rest#setup
 * @see node_modules/apollo-link-rest/restLink.d.ts (`export declare class RestLink extends ApolloLink`)
 */
export type UniswapRestLink = RestLink extends ApolloLink ? RestLink : never
