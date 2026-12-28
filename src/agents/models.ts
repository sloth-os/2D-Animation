import type { StreamFn } from '@earendil-works/pi-agent-core';
import { createModels, createProvider, type Api, type Model, type Provider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';

/** Where the agents' language model runs. Everything is optional: the studio works without any of it. */
export type Brain = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'local' | 'relay';
export const BRAINS: Record<Brain, { label: string; hint: string; needsKey: boolean }> = {
  local: { label: 'On this computer or network', hint: 'Ollama, LM Studio, llama.cpp, vLLM: anything that speaks the OpenAI chat API. Works offline.', needsKey: false },
  anthropic: { label: 'Anthropic', hint: 'Needs an API key and a connection.', needsKey: true },
  openai: { label: 'OpenAI', hint: 'Needs an API key and a connection.', needsKey: true },
  google: { label: 'Google Gemini', hint: 'Needs an API key and a connection.', needsKey: true },
  openrouter: { label: 'OpenRouter', hint: 'Needs an API key and a connection.', needsKey: true },
  relay: { label: 'This studio’s server', hint: 'The server holds the key (LLM_BASE_URL, LLM_API_KEY), so the browser never sees it.', needsKey: false },
};
export interface BrainSettings { brain: Brain; model: string; key: string; baseUrl: string; images: boolean }
export interface Connected { model: Model<Api>; stream: StreamFn; sees: boolean; /** How long the crew's agents think before they act. */ thinking?: 'off' | 'low' }

async function hosted(brain: Brain): Promise<Provider> {
  // Loaded when chosen, so a film editor who never uses agents downloads none of this.
  switch (brain) {
    case 'anthropic': return (await import('@earendil-works/pi-ai/providers/anthropic')).anthropicProvider();
    case 'openai': return (await import('@earendil-works/pi-ai/providers/openai')).openaiProvider();
    case 'google': return (await import('@earendil-works/pi-ai/providers/google')).googleProvider();
    case 'openrouter': return (await import('@earendil-works/pi-ai/providers/openrouter')).openrouterProvider();
    default: throw new Error('This choice has no list of models.');
  }
}

/** Models a person can pick: the catalogue for a hosted provider, or what a local server says it has. */
export async function listModels(s: Pick<BrainSettings, 'brain' | 'baseUrl' | 'key'>): Promise<{ id: string; name: string }[]> {
  if (s.brain === 'local' || s.brain === 'relay') {
    const response = await fetch(`${base(s)}/models`, { headers: s.key ? { authorization: `Bearer ${s.key}` } : {} });
    if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    return ((await response.json()).data ?? []).map((m: { id: string }) => ({ id: m.id, name: m.id }));
  }
  const models = createModels(); models.setProvider(await hosted(s.brain));
  // The agents work by calling tools, so chat models only.
  return models.getModels(s.brain).filter((m) => 'contextWindow' in m && (m as Model<Api>).contextWindow >= 30000).map((m) => ({ id: m.id, name: m.name }));
}
const base = (s: Pick<BrainSettings, 'brain' | 'baseUrl'>) => (s.brain === 'relay' ? new URL('/llm/v1', location.href).href : s.baseUrl.replace(/\/+$/, ''));

export async function connect(s: BrainSettings): Promise<Connected> {
  if (!s.model) throw new Error('Choose a model for the agents in Settings.');
  const models = createModels({ identity: { attribution: null } });
  if (s.brain === 'local' || s.brain === 'relay') {
    if (s.brain === 'local' && !/^https?:\/\//.test(s.baseUrl)) throw new Error('Enter the address of the model server in Settings.');
    // Qwen thinks long before every answer unless it is told not to, and those words are paid for too.
    const thinks = /qwen-?[3-9]/i.test(s.model);
    const model: Model<'openai-completions'> = {
      id: s.model, name: s.model, api: 'openai-completions', provider: s.brain, baseUrl: base(s), reasoning: thinks, input: s.images ? ['text', 'image'] : ['text'],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 128000, maxTokens: 8192, compat: { supportsDeveloperRole: false, supportsStore: false, supportsReasoningEffort: false, maxTokensField: 'max_tokens', ...(thinks ? { thinkingFormat: 'qwen' as const } : {}) },
    };
    models.setProvider(createProvider({ id: s.brain, name: s.brain, baseUrl: model.baseUrl, auth: { apiKey: { name: 'key', resolve: async () => ({ auth: { apiKey: s.key || 'none' } }) } }, models: [model], api: openAICompletionsApi() }));
    return { model: model as Model<Api>, stream: models.streamSimple.bind(models) as StreamFn, sees: s.images, thinking: 'off' };
  }
  if (!s.key) throw new Error(`Enter your ${BRAINS[s.brain].label} key in Settings.`);
  models.setProvider(await hosted(s.brain));
  const model = models.getModel(s.brain, s.model) as Model<Api> | undefined;
  if (!model) throw new Error(`${BRAINS[s.brain].label} has no model "${s.model}" in this studio’s list. Choose another in Settings.`);
  const stream: StreamFn = (m, context, options) => models.streamSimple(m, context as never, { ...options, apiKey: s.key });
  return { model, stream, sees: model.input.includes('image') };
}
