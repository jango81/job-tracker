import { FakeLlmClient } from '../../test/doubles/fake-llm-client.js';
import { RecordingLlmClient } from './recording-llm-client.js';

describe('RecordingLlmClient.lastAnswer', () => {
  const signal = new AbortController().signal;
  const request = { messages: [], maxTokens: 1 };

  it('returns null before any answer is recorded', () => {
    const recorder = new RecordingLlmClient(new FakeLlmClient());

    expect(recorder.lastAnswer()).toBeNull();
  });

  it('returns the content of the last answer as the model wrote it', async () => {
    const inner = new FakeLlmClient();
    inner.queue(
      { content: { company: 'First Oy' }, usage: null },
      { content: { company: 'Second Oy' }, usage: null },
    );
    const recorder = new RecordingLlmClient(inner);

    await recorder.completeJson(request, signal);
    await recorder.completeJson(request, signal);

    expect(recorder.lastAnswer()).toEqual({ company: 'Second Oy' });
    expect(inner.requests).toHaveLength(2);
  });

  it('keeps the earlier answer when a later call throws', async () => {
    const inner = new FakeLlmClient();
    inner.queue(
      { content: { company: 'First Oy' }, usage: null },
      new Error('boom'),
    );
    const recorder = new RecordingLlmClient(inner);

    await recorder.completeJson(request, signal);
    await expect(recorder.completeJson(request, signal)).rejects.toThrow(
      'boom',
    );

    expect(recorder.lastAnswer()).toEqual({ company: 'First Oy' });
  });
});
