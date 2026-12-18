import { format } from '@coreui/input-mask'
import {
 createSSRApp, defineComponent, h, ref, withDirectives
} from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { useInputMask, vInputMask } from '../../src/index.ts'

describe('server rendering', () => {
  it('V8 renders the composable and the directive on the server without a DOM', async () => {
    const App = defineComponent(() => {
      const field = ref(null)

      useInputMask(field, { mask: '+48 000 000 000' })

      return () => [
        h('input', { ref: field, value: format('123456789', '+48 000 000 000') }),
        withDirectives(h('input'), [[vInputMask, '00-00']])
      ]
    })

    expect(typeof document).toBe('undefined')
    expect(await renderToString(createSSRApp(App))).toBe(
      '<!--[--><input value="+48 123 456 789"><input><!--]-->'
    )
  })
})
