import { describe, expect, it } from 'vitest'
import { isPlainTextBody, planMessageBody, shouldClampMessage } from '../src/client/message-body.ts'

describe('Message body', () => {
  it('accepts plain-prose bodies for literal mention rendering', () => {
    expect(isPlainTextBody('@lead please review the diff')).toBe(true)
    expect(isPlainTextBody('two lines\nwith a normal break')).toBe(true)
  })

  it('rejects Markdown-bearing bodies from literal mention rendering', () => {
    expect(isPlainTextBody('run this:\n```js\nconst lead = 1\n```')).toBe(false)
    expect(isPlainTextBody('use `npm test` here')).toBe(false)
    expect(isPlainTextBody('## heading body')).toBe(false)
    expect(isPlainTextBody('- list item')).toBe(false)
    expect(isPlainTextBody('> quoted line')).toBe(false)
    expect(isPlainTextBody('1. ordered item')).toBe(false)
    expect(isPlainTextBody('| a | b |')).toBe(false)
    expect(isPlainTextBody('see [docs](https://example.com) now')).toBe(false)
    expect(isPlainTextBody('bold **word** inside')).toBe(false)
    expect(isPlainTextBody('snake_case_word')).toBe(false)
  })

  it('plans Human bodies as inline mentions with the unmatched fallback row', () => {
    const plan = planMessageBody('你好 @builder 请看', { human: true, mentionNames: ['builder', 'tester'], canOpenRefs: true })
    expect(plan.render).toBe('inline')
    expect(plan.inline?.segments).toEqual([
      { text: '你好 ', mention: false },
      { text: '@builder', mention: true, name: 'builder' },
      { text: ' 请看', mention: false },
    ])
    expect(plan.fallbackNames).toEqual(['tester'])
    expect(plan.fallbackRefs).toEqual([])
    expect(plan.taskRefs).toEqual([])
  })

  it('keeps a plain Agent body literal only when it carries navigable refs', () => {
    const plain = planMessageBody('纯文本回复', { human: false, canOpenRefs: true })
    expect(plain.render).toBe('markdown')
    const task = planMessageBody('请看 task:0123abcd-0000-0000-0000-000000000000', { human: false, canOpenRefs: true })
    expect(task.render).toBe('literal')
    expect(task.taskRefs).toEqual(['task:0123abcd-0000-0000-0000-000000000000'])
    expect(task.threadRefs).toEqual([])
    const abbreviated = planMessageBody('请看 task:0123abcd', { human: false, canOpenRefs: true })
    expect(abbreviated.render).toBe('literal')
    expect(abbreviated.taskRefs).toEqual(['task:0123abcd'])
    // Thread refs take the same literal path so their chips resolve in place.
    const thread = planMessageBody('见 thread:0f0ad7ce', { human: false, canOpenRefs: true })
    expect(thread.render).toBe('literal')
    expect(thread.threadRefs).toEqual(['thread:0f0ad7ce'])
    expect(thread.taskRefs).toEqual([])
  })

  it('keeps rich Agent bodies on Markdown and paints their refs inline when navigation is available', () => {
    const body = '# 标题\n\n见 project:0123abcd-0000-0000-0000-000000000000'
    const plan = planMessageBody(body, { human: false, mentionNames: ['tester'], canOpenRefs: true })
    expect(plan.render).toBe('markdown')
    expect(plan.richAgentBody).toBe(true)
    // Rich Markdown refs render at their authored position through the
    // post-render pass, so the trailing chip row keeps only unmatched names.
    expect(plan.fallbackRefs).toEqual([])
    expect(plan.fallbackNames).toEqual(['tester'])
    expect(plan.taskRefs).toEqual([])
    expect(plan.threadRefs).toEqual([])
  })

  it('keeps the full mention row and no ref links on surfaces without navigation', () => {
    const plan = planMessageBody('你好 @builder', { human: true, mentionNames: ['builder'], canOpenRefs: false })
    expect(plan.render).toBe('inline')
    expect(plan.fallbackNames).toEqual([])
    const rich = planMessageBody('**粗体** @builder', { human: false, mentionNames: ['builder'], canOpenRefs: false })
    expect(rich.render).toBe('markdown')
    expect(rich.fallbackNames).toEqual(['builder'])
    expect(rich.fallbackRefs).toEqual([])
    expect(rich.taskRefs).toEqual([])
    // Without navigation the post-render pass cannot paint refs inline, so
    // rich Markdown bodies keep their branded refs in the trailing row.
    const refBody = planMessageBody('**粗体** 见 project:0123abcd-0000-0000-0000-000000000000', { human: false, mentionNames: ['builder'], canOpenRefs: false })
    expect(refBody.render).toBe('markdown')
    expect(refBody.fallbackRefs).toEqual(['project:0123abcd-0000-0000-0000-000000000000'])
  })

  it('strips attachment prompt lines and keeps the raw body when stripping empties it', () => {
    const plan = planMessageBody('[attachment] /tmp/a.png\n看图', { human: true, canOpenRefs: false })
    expect(plan.displayBody).toBe('看图')
    const raw = planMessageBody('[attachment] /tmp/a.png', { human: true, canOpenRefs: false })
    expect(raw.displayBody).toBe('[attachment] /tmp/a.png')
  })

  it('clamps bodies purely by their displayed character count', () => {
    expect(shouldClampMessage('短消息')).toBe(false)
    expect(shouldClampMessage('字'.repeat(600))).toBe(false)
    expect(shouldClampMessage('字'.repeat(601))).toBe(true)
  })
})
