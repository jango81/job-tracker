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
    expect(recorder.answerCount()).toBe(2);
  });
});
