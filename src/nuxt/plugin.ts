// @ts-expect-error resolved by Nuxt
import { defineNuxtPlugin } from '#app'

export default defineNuxtPlugin(() => {
  // @ts-expect-error resolved by the pintell Vite plugin
  import('virtual:pintell-entry')
})
