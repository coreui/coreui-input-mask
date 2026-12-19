/**
 * What one token character accepts: a pattern, or a pattern tested after `transform`.
 */
export type TokenDefinition = RegExp | { test: RegExp; transform: (char: string) => string }

export type MaskOptions = {
  /**
   * Adds or replaces token characters. Each key is one character of the pattern.
   */
  tokens?: Record<string, TokenDefinition>
  /**
   * A guide shown in the empty slots while the user types. One character fills every slot; a longer guide needs one character for every character of the pattern, a `\` escape not counted.
   */
  maskPlaceholder?: string
}

export type Token = {
  readonly before: readonly string[]
  readonly test: RegExp
  readonly transform?: (char: string) => string
  readonly placeholder?: string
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

const LONE_SURROGATE = /^[\uD800-\uDFFF]$/

export const accept = (token: Token, char: string): string | undefined => {
  const result = token.transform ? token.transform(char) : char

  return [...result].length === 1 && !LONE_SURROGATE.test(result) && token.test.test(result) ?
    result :
    undefined
}

const stateless = (test: RegExp) => new RegExp(test.source, test.flags.replace(/[gy]/g, ''))

/**
 * Compiles a pattern once for the functions that take a mask.
 * @param pattern The pattern.
 * @param options `tokens` and `maskPlaceholder`.
 * @returns The compiled mask.
 * @throws {TypeError} For an invalid pattern or placeholder.
 */
export function compileMask(pattern: string, options: MaskOptions = {}): Mask {
  const definitions = { ...DEFAULT_TOKENS, ...options.tokens }
  const tokens: Token[] = []
  const guide = [...(options.maskPlaceholder ?? '')]
  let literals: string[] = []
  let escaped = false
  let slot = 0

  for (const char of pattern) {
    if (char === '\\' && !escaped) {
      escaped = true
      continue
    }

    const definition = escaped ? undefined : definitions[char]

    if (definition) {
      const withTransform = 'transform' in definition

      const token: Token = {
        before: literals,
        test: stateless(withTransform ? definition.test : definition),
        transform: withTransform ? definition.transform : undefined,
        placeholder: guide.length > 1 ? guide[slot] : guide[0]
      }

      tokens.push(token)
      literals = []
    } else {
      literals.push(char)
    }

    escaped = false
    slot++
  }

  if (guide.length > 1 && guide.length !== slot) {
    throw new TypeError(
      `Input mask placeholder needs one character or one per character of "${pattern}".`
    )
  }

  if (escaped) {
    throw new TypeError(`Input mask "${pattern}" ends with an unfinished escape.`)
  }

  for (const { placeholder } of tokens) {
    if (
      placeholder !== undefined &&
      tokens.some(token => accept(token, placeholder) !== undefined)
    ) {
      throw new TypeError(
        `Input mask placeholder "${placeholder}" is a character the mask accepts.`
      )
    }
  }

  if (tokens.length === 0) {
    throw new TypeError(`Input mask "${pattern}" has no editable character.`)
  }

  return { pattern, tokens, suffix: literals.join('') }
}

export function resolveMask(mask: Mask | string): Mask {
  return typeof mask === 'string' ? compileMask(mask) : mask
}
