import { describe, expect, it } from 'vitest'
import { isSingleBrandedRef, splitBrandedRefs } from '../src/client/branded-refs.ts'

describe('Branded refs', () => {
  it('splits branded refs, tolerating doubled colons and canonicalizing them', () => {
    const refText = 'task:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01'
    expect(splitBrandedRefs(`源头 ${refText} 结束`)).toEqual([
      { text: '源头 ' },
      { text: refText, ref: refText },
      { text: ' 结束' },
    ])
    // A doubled colon or uppercase UUID from model output still resolves,
    // canonicalized to the lowercase single-colon ref the Host mints.
    expect(splitBrandedRefs('见 TASK::0F0AD7CE-11D3-4C05-8A9E-6F2B1C9D7E01 即可')).toEqual([
      { text: '见 ' },
      { text: 'TASK::0F0AD7CE-11D3-4C05-8A9E-6F2B1C9D7E01', ref: refText },
      { text: ' 即可' },
    ])
    // Bodies written before the rename cite Projects by their Channel ref.
    expect(splitBrandedRefs('见 channel:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01')).toEqual([
      { text: '见 ' },
      { text: 'channel:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01', ref: 'project:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01' },
    ])
    // A tripled colon is not a ref, and prose colons never linkify.
    expect(splitBrandedRefs('task:::0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01')).toEqual([
      { text: 'task:::0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01' },
    ])
    // Abbreviated UUIDs — plain hex runs or truncations with hyphens — are
    // ref candidates; resolution later decides whether they exist.
    expect(splitBrandedRefs('尾缀 task:0f0ad7 与截断 task:0f0ad7ce-11d3')).toEqual([
      { text: '尾缀 ' },
      { text: 'task:0f0ad7', ref: 'task:0f0ad7' },
      { text: ' 与截断 ' },
      { text: 'task:0f0ad7ce-11d3', ref: 'task:0f0ad7ce-11d3' },
    ])
    // Below 6 hex chars a branded-looking run stays prose.
    expect(splitBrandedRefs('task:cafe 是咖啡')).toEqual([
      { text: 'task:cafe 是咖啡' },
    ])
    // Member refs match the same shape; the roster map decides existence.
    expect(splitBrandedRefs('问 member:6e8a5b10-df16-4ec0-943a-63738010953f').slice(1)).toEqual([
      { text: 'member:6e8a5b10-df16-4ec0-943a-63738010953f', ref: 'member:6e8a5b10-df16-4ec0-943a-63738010953f' },
    ])
    // The Human id is not hex-shaped, so it never becomes a ref candidate.
    expect(splitBrandedRefs('问 member:human')).toEqual([
      { text: '问 member:human' },
    ])
  })

  it('detects strings whose whole content is one branded ref', () => {
    expect(isSingleBrandedRef(' task::0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01 ')).toBe(true)
    expect(isSingleBrandedRef('thread:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01')).toBe(true)
    expect(isSingleBrandedRef('编号 task:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01')).toBe(false)
    expect(isSingleBrandedRef('task:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e01 task:0f0ad7ce-11d3-4c05-8a9e-6f2b1c9d7e02')).toBe(false)
    expect(isSingleBrandedRef('')).toBe(false)
    // Abbreviated UUID prefixes count as ref candidates once they carry the
    // branded prefix plus at least 6 hex chars; length decides below that.
    expect(isSingleBrandedRef('task:0f0ad7ce')).toBe(true)
    expect(isSingleBrandedRef('task:cafe')).toBe(false)
  })
})
