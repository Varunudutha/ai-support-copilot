import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/config/env.js', () => ({
  env: { OLLAMA_MODEL: 'qwen2.5:1.5b-instruct' },
}))

vi.mock('../src/services/vectorSearchService.js', () => ({
  searchKnowledgeChunks: vi.fn(),
}))

vi.mock('../src/services/ollamaService.js', () => ({
  generateOllamaAnswer: vi.fn(),
}))

import { searchKnowledgeChunks } from '../src/services/vectorSearchService.js'
import { generateOllamaAnswer } from '../src/services/ollamaService.js'
import { generateRagAnswer, RAG_NO_ANSWER } from '../src/services/ragService.js'
import type { KnowledgeSearchResult } from '../src/services/vectorSearchService.js'

const chunk: KnowledgeSearchResult = {
  id: 'chunk-1',
  documentId: 'document-1',
  chunkIndex: 0,
  content: 'Returns are accepted within 30 days.',
  sourceName: 'returns-policy.txt',
  mimeType: 'text/plain',
  pageCount: null,
  score: 0.88,
}

const searchMock = vi.mocked(searchKnowledgeChunks)
const ollamaMock = vi.mocked(generateOllamaAnswer)

afterEach(() => {
  vi.clearAllMocks()
})

describe('generateRagAnswer', () => {
  it('returns an answer with only citations validated against retrieved sources', async () => {
    searchMock.mockResolvedValue([chunk])
    ollamaMock.mockResolvedValue({
      answer: 'Returns are accepted within 30 days.',
      citationIds: ['S1', 'S99'],
    })

    const result = await generateRagAnswer('workspace-1', 'What is the return window?')

    expect(result).toMatchObject({
      answer: 'Returns are accepted within 30 days.',
      grounded: true,
      model: 'qwen2.5:1.5b-instruct',
    })
    expect(result.citations).toHaveLength(1)
    expect(result.citations[0]).toMatchObject({
      citationId: 'S1',
      id: 'chunk-1',
      sourceName: 'returns-policy.txt',
      excerpt: 'Returns are accepted within 30 days.',
    })
  })

  it('does not call Ollama when vector search returns no chunks', async () => {
    searchMock.mockResolvedValue([])

    const result = await generateRagAnswer('workspace-1', 'What is our refund policy?')

    expect(result).toMatchObject({ answer: RAG_NO_ANSWER, grounded: false, citations: [] })
    expect(ollamaMock).not.toHaveBeenCalled()
  })

  it('abstains when Ollama returns no verifiable citation IDs', async () => {
    searchMock.mockResolvedValue([chunk])
    ollamaMock.mockResolvedValue({
      answer: 'The return period is 90 days.',
      citationIds: ['made-up-source'],
    })

    const result = await generateRagAnswer('workspace-1', 'What is the return window?')

    expect(result).toMatchObject({ answer: RAG_NO_ANSWER, grounded: false, citations: [] })
  })
})


describe('workspace AI preferences', () => {
  it('passes preferences to the model and caps retrieval', async () => {
    searchMock.mockResolvedValue([chunk])
    ollamaMock.mockResolvedValue({ answer: '30 days.', citationIds: ['S1'] })
    const aiConfig = { tone: 'friendly', language: 'English', responseLength: 'short', maxSources: 2 }
    const result = await generateRagAnswer('workspace-1', 'Return window?', 5, { aiConfig })
    expect(searchMock).toHaveBeenCalledWith('workspace-1', 'Return window?', 2)
    expect(ollamaMock).toHaveBeenCalledWith('Return window?', expect.any(Object), aiConfig)
    expect(result.citations).toHaveLength(1)
  })
  it('uses the configured fallback when no source is found', async () => {
    searchMock.mockResolvedValue([])
    const result = await generateRagAnswer('workspace-1', 'Unknown?', 5, { aiConfig: { fallbackMessage: 'Please contact support.' } })
    expect(result).toMatchObject({ grounded: false, answer: 'Please contact support.', citations: [] })
  })
  it('excludes conversation history when history is disabled', async () => {
    searchMock.mockResolvedValue([chunk])
    ollamaMock.mockResolvedValue({ answer: '30 days.', citationIds: ['S1'] })
    await generateRagAnswer('workspace-1', 'Return window?', 5, {
      aiConfig: { maxConversationHistory: 0 },
      conversationHistory: [{ senderType: 'customer', content: 'PRIVATE HISTORY MARKER', createdAt: new Date() }],
    })
    expect(ollamaMock.mock.calls[0]?.[1].context).not.toContain('PRIVATE HISTORY MARKER')
  })
})


describe('minimum evidence', () => {
  it('abstains below the configured threshold despite a valid citation', async () => {
    searchMock.mockResolvedValue([{ ...chunk, score: 0.61 }])
    ollamaMock.mockResolvedValue({ answer: '30 days.', citationIds: ['S1'] })
    const result = await generateRagAnswer('workspace-1', 'Return window?', 5, {
      aiConfig: { confidenceThreshold: 75, fallbackMessage: 'Please contact support.' },
    })
    expect(result).toMatchObject({ grounded: false, confidence: 61, citations: [], answer: 'Please contact support.' })
  })
  it('accepts evidence equal to the minimum', async () => {
    searchMock.mockResolvedValue([{ ...chunk, score: 0.75 }])
    ollamaMock.mockResolvedValue({ answer: '30 days.', citationIds: ['S1'] })
    const result = await generateRagAnswer('workspace-1', 'Return window?', 5, { aiConfig: { confidenceThreshold: 75 } })
    expect(result).toMatchObject({ grounded: true, confidence: 75 })
  })
})
