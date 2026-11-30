import { beforeEach, describe, expect, it, vi } from 'vitest';

const providerFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/audio-provider-fetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/audio-provider-fetch')>()),
  audioProviderFetch: providerFetch,
}));

import { transcribeAudio } from '@/lib/audio/asr-providers';
import { generateTTS } from '@/lib/audio/tts-providers';

const baseUrl = 'https://provider.example/api/v1';
const voice = 'longanhuan_v3.1';
const tts = {
  providerId: 'qwen-tts' as const,
  modelId: 'qwen-audio-3.1-tts-flash',
  voice,
  voices: [{ id: voice, name: 'Fictional voice fixture' }],
  speed: 1.5,
  baseUrl,
  apiKey: 'fixture',
};

function audioStream(...frames: string[]) {
  const body = new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
}

beforeEach(() => providerFetch.mockReset());

describe('Qwen Audio 3.1', () => {
  it('sends the native ASR message and reads the structured transcript', async () => {
    providerFetch.mockResolvedValue(Response.json({ output: { sentence: { text: '你好' } } }));
    const result = await transcribeAudio(
      {
        providerId: 'qwen-asr',
        modelId: 'qwen-audio-3.1-asr-flash',
        language: 'zh',
        apiKey: 'fixture',
        baseUrl,
      },
      new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/wav' }),
    );
    expect(result).toEqual({ text: '你好' });
    const [url, init] = providerFetch.mock.calls[0];
    expect(url).toBe(`${baseUrl}/services/aigc/multimodal-generation/generation`);
    expect(JSON.parse(init.body)).toMatchObject({
      input: {
        messages: [
          {
            content: [{ type: 'input_audio', input_audio: { data: 'data:audio/wav;base64,AQID' } }],
          },
        ],
      },
      parameters: { format: 'wav', language_hints: ['zh'] },
    });
  });

  it('assembles streamed synthesis segments into a WAV at the requested speed', async () => {
    providerFetch.mockResolvedValue(
      audioStream(
        'data: {"output":{"audio":{"data":"AQI=',
        '"}}}\n\ndata: {"output":{"audio":{"data":"AwQ="}}}\n\n',
        'data: {"output":{"finish_reason":"stop"}}\n\n',
      ),
    );
    const result = await generateTTS(tts, '测试');
    expect(result.format).toBe('wav');
    const audio = Buffer.from(result.audio);
    expect(audio.toString('ascii', 0, 4)).toBe('RIFF');
    expect(audio.readUInt32LE(24)).toBe(24000);
    expect(Array.from(audio.subarray(44))).toEqual([1, 2, 3, 4]);
    const [url, init] = providerFetch.mock.calls[0];
    expect(url).toBe(`${baseUrl}/services/audio/tts/SpeechSynthesizer`);
    expect(init.headers['X-DashScope-SSE']).toBe('enable');
    expect(JSON.parse(init.body).input).toMatchObject({ format: 'pcm', rate: 1.5, voice });
  });

  it('rejects an unfinished synthesis stream', async () => {
    providerFetch.mockResolvedValue(audioStream('data: {"output":{"audio":{"data":"AQI="}}}\n\n'));
    await expect(generateTTS(tts, '测试')).rejects.toThrow('incomplete audio');
  });
});
