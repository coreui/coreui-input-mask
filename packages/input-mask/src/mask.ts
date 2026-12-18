export type TokenDefinition = RegExp | { test: RegExp; transform: (char: string) => string }

export type MaskOptions = {
  tokens?: Record<string, TokenDefinition>
}

export type Token = {
  readonly before: readonly string[]
  readonly test: RegExp
  readonly transform?: (char: string) => string
}

export type Mask = {
  readonly pattern: string
  readonly tokens: readonly Token[]
  readonly suffix: string
}

const DEFAULT_TOKENS: Record<string, TokenDefinition> = {
  0: /\d/,
  a: /\p{L}/u,
  '*': /[\p{L}\d]/u
}

const stateless = (test: RegExp) => new RegExp(test.source, test.flags.replace(/[gy]/g, ''))

export function compileMask(pattern: string, options: MaskOptions = {}): Mask {
  const definitions = { ...DEFAULT_TOKENS, ...options.tokens }
  const tokens: Token[] = []
  let literals: string[] = []
  let escaped = false

  for (const char of pattern) {
    if (char === '\\' && !escaped) {
      escaped = true
      continue
    }

    const definition = escaped ? undefined : definitions[char]

    if (definition) {
      const withTransform = 'transform' in definition

      tokens.push({
        before: literals,
        test: stateless(withTransform ? definition.test : definition),
        transform: withTransform ? definition.transform : undefined
      })
      literals = []
    } else {
      literals.push(char)
    }

    escaped = false
  }

  if (escaped) {
    throw new TypeError(`Input mask "${pattern}" ends with an unfinished escape.`)
  }

  if (tokens.length === 0) {
    throw new TypeError(`Input mask "${pattern}" has no editable character.`)
  }

  return { pattern, tokens, suffix: literals.join('') }
}

export function resolveMask(mask: Mask | string): Mask {
  return typeof mask === 'string' ? compileMask(mask) : mask
}
