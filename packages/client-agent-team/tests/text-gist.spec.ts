import { describe, expect, it } from 'vitest'
import { plainGist } from '../src/client/text-gist.ts'

describe('Plain text gist', () => {
  it('projects one compact line to plain text, never its Markdown source', () => {
    expect(plainGist('**讨论 Momo 与 Reeve 的职责边界** Human 让我们交流')).toBe('讨论 Momo 与 Reeve 的职责边界 Human 让我们交流')
    // The Host hands a bounded source line; the projection still strips a pair
    // whose closer survived the wire bound.
    expect(plainGist('**讨论 Momo 与 Reeve 的职责边界，避免两层澄清和转发。** Hu…')).toBe('讨论 Momo 与 Reeve 的职责边界，避免两层澄清和转发。 Hu…')
    expect(plainGist('# 标题\n正文')).toBe('标题')
    expect(plainGist('用 `plainGist` 读 [文档](https://example.com)')).toBe('用 plainGist 读 文档')
    // A card title never disappears because a body opens with a blank line.
    expect(plainGist('\n**第一行**\n第二行')).toBe('第一行')
  })

  it('bounds a compact line only after projecting it', () => {
    // Projection first: a cut inside `**…**` would leave an opener that no
    // longer pairs with anything.
    expect(plainGist(`**${'长'.repeat(80)}**`, 20)).toBe(`${'长'.repeat(19)}…`)
    expect(plainGist('短 尾巴', 20)).toBe('短 尾巴')
    expect(plainGist('x'.repeat(130))).toBe(`${'x'.repeat(119)}…`)
    expect(plainGist('甲\t乙  丙')).toBe('甲 乙 丙')
  })

  it('bounds a compact line by code points, never splitting an astral character', () => {
    const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    // 120 astral characters are exactly the default bound: no ellipsis, and
    // no half of a surrogate pair left where a UTF-16 slice used to cut.
    const balloons = '🎈'.repeat(120)
    expect(plainGist(balloons)).toBe(balloons)
    expect(LONE_SURROGATE.test(plainGist(balloons))).toBe(false)
    // One over the bound keeps 119 whole characters plus the ellipsis.
    expect(plainGist('🎈'.repeat(121))).toBe(`${'🎈'.repeat(119)}…`)
    // A custom bound counts the same unit when BMP and astral characters mix.
    expect(plainGist(`a${'🎈'.repeat(10)}`, 5)).toBe('a🎈🎈🎈…')
    // The source bound cuts on the same unit. A large max exposes that edge:
    // 2047 BMP characters leave the 2048th UTF-16 unit mid-surrogate.
    const long = plainGist(`${'x'.repeat(2047)}${'🎈'.repeat(4)}`, 2050)
    expect(LONE_SURROGATE.test(long)).toBe(false)
    expect(long).toBe(`${'x'.repeat(2047)}🎈`)
  })
})
