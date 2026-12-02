import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { StepRefusal } from '@/lib/server/generation/steps/context';
import {
  generateSceneContent,
  type SceneContentInput,
} from '@/lib/server/generation/steps/scene-content';
import type { PdfImage, SceneOutline } from '@/lib/types/generation';

import { fakeModel, testLogger } from './helpers';

const mocks = vi.hoisted(() => ({
  callLLM: vi.fn(),
  generateSceneContent: vi.fn(),
  resolveVisionImagesStub: vi.fn(),
}));

vi.mock('@/lib/ai/llm', () => ({ callLLM: mocks.callLLM }));
vi.mock('@openmaic/generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@openmaic/generation')>()),
  generateSceneContent: mocks.generateSceneContent,
}));

const visionModel = fakeModel({
  modelInfo: { outputWindow: 4096, capabilities: { vision: true } } as never,
});

const outline: SceneOutline = {
  id: 'o1',
  order: 1,
  type: 'slide',
  title: 'Leaves',
  description: 'How leaves work',
  keyPoints: ['stomata'],
  suggestedImageIds: ['img_2', 'img_1'],
};

const image = (id: string, pageNumber: number): PdfImage => ({
  id,
  src: '',
  pageNumber,
  description: `figure ${id}`,
});

const body = {
  outline,
  allOutlines: [outline],
  pdfImages: [image('img_1', 1), image('img_2', 2), image('img_3', 3)],
  imageMapping: { img_1: 'asset-1', img_2: 'asset-2', img_3: 'asset-3' },
  stageInfo: { name: 'Plants' },
  stageId: 'stage-1',
  languageDirective: 'Teach in English.',
};

const content = { elements: [], remark: 'generated' };
let imageSrc: string;
beforeAll(async () => {
  const png = await sharp({ create: { width: 32, height: 24, channels: 3, background: 'white' } })
    .png()
    .toBuffer();
  imageSrc = `data:image/png;base64,${png.toString('base64')}`;
});

describe('scene content step', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.generateSceneContent.mockReset();
    mocks.generateSceneContent.mockResolvedValue(content);
    mocks.resolveVisionImagesStub.mockReset();
    mocks.resolveVisionImagesStub.mockImplementation(
      async (images: { id: string; src: string }[]) =>
        images.filter((img) => img.src !== 'asset-2').map((img) => ({ ...img, src: imageSrc })),
    );
  });

  function input(): SceneContentInput {
    return {
      outline: body.outline,
      pdfImages: body.pdfImages,
      imageMapping: body.imageMapping,
      languageDirective: body.languageDirective,
      targetLanguage: '',
      model: visionModel,
    };
  }

  it('explains the authored opener in the first content call only and leaves the saved outline intact', async () => {
    const hook = {
      id: 'queue',
      domain: '逻辑',
      question: '哪一队更快？',
      options: ['短', '长'],
      answerIndex: 1,
      explanation: '处理速度决定等待时间。',
    };
    const ordinary = { ...input(), pdfImages: undefined };
    const first = { ...ordinary, openingHook: hook };
    const unchanged = structuredClone(first.outline);
    mocks.callLLM.mockResolvedValue({ text: 'ok' });
    mocks.generateSceneContent.mockImplementation(async (_outline, aiCall) => {
      await aiCall('Teach', 'Create this page');
      return content;
    });
    const result = await generateSceneContent(first, {
      log: testLogger(),
      resolveVisionImages: vi.fn(),
    });
    expect(mocks.callLLM.mock.calls[0][0].prompt).toContain(hook.explanation);
    expect(mocks.callLLM.mock.calls[0][0].prompt).toContain('concrete new example');
    expect(mocks.callLLM.mock.calls[0][0].prompt).toContain(
      'Do not repeat the icebreaker question',
    );
    expect(first.outline).toEqual(unchanged);
    expect(result.effectiveOutline.description).toBe(unchanged.description);
    expect(JSON.stringify(result)).not.toContain('Opening prediction (course content)');

    await generateSceneContent(ordinary, { log: testLogger(), resolveVisionImages: vi.fn() });
    expect(mocks.callLLM.mock.calls[1][0].prompt).toBe('Create this page');
  });

  it("attaches the outline's images as resolved, dropping one that does not resolve", async () => {
    const resolveVisionImages = vi.fn(mocks.resolveVisionImagesStub);
    const result = await generateSceneContent(input(), { log: testLogger(), resolveVisionImages });

    expect(result).toEqual({ content, effectiveOutline: expect.objectContaining({ id: 'o1' }) });
    const [effectiveOutline, , options] = mocks.generateSceneContent.mock.calls[0]!;
    expect(effectiveOutline).toMatchObject({ title: 'Leaves', type: 'slide' });
    expect(options.visionEnabled).toBe(true);
    // Only the assigned images, in page order, minus the one that did not resolve.
    expect(options.assignedImages.map((img: PdfImage) => img.id)).toEqual(['img_1']);
    expect(options.imageMapping).toEqual({ img_1: 'asset-1', img_3: 'asset-3' });
    expect(options.resolvedVisionImages).toEqual([{ id: 'img_1', src: imageSrc }]);
    expect(options.targetLanguage).toBeUndefined();
  });

  it('refuses when the generator produces nothing', async () => {
    mocks.generateSceneContent.mockResolvedValue(null);
    const failure = await generateSceneContent(input(), {
      log: testLogger(),
      resolveVisionImages: mocks.resolveVisionImagesStub,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(StepRefusal);
    expect(failure).toMatchObject({
      reason: 'generation-failed',
      message: 'Failed to generate content: Leaves',
    });
  });
});
