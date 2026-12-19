import mdx from '@astrojs/mdx'
import { coreuiDocs } from '@coreui/astro-docs/integration'
import { defineConfig } from 'astro/config'

export default defineConfig({
  integrations: [...coreuiDocs(), mdx()]
})
