import { createSignal, For, onSettled, Show } from 'solid-js';
import {
  DEFAULT_SETTINGS,
  MLX_KOKORO_SIDECAR_PRESET,
  MLX_QWEN3_SIDECAR_PRESET,
} from '../../src/shared/storage';
import type {
  CodeBlockPolicy,
  KokoroDevicePreference,
  LocalModelId,
  LocalModelStatus,
  LocalModelStatusMap,
  MiliVoiceId,
  PlaybackSnapshot,
  RuntimeMessage,
  TtsRoutingMode,
  WebReaderSettings,
} from '../../src/shared/types';
import { KOKORO_VOICES } from '../../src/tts/kokoro-browser-provider';
import { MILI_VOICES } from '../../src/tts/mili-tts-provider';
import { formatBytes } from '../../src/tts/model-cache';
import type { SidecarHealthResult } from '../../src/tts/openai-sidecar-provider';

const EMPTY_SNAPSHOT: PlaybackSnapshot = {
  tabId: null,
  status: 'idle',
  document: null,
  chunks: [],
  currentChunkIndex: 0,
  currentBlockId: null,
  activeEngine: null,
  skippedBlockIds: [],
  errorMessage: null,
  noticeMessage: null,
};

const INITIAL_MODEL_STATUSES: LocalModelStatusMap = {
  'mili-tts': {
    id: 'mili-tts',
    label: 'mili-tts（中文极速）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: 7_023_776,
    backend: 'wasm-simd',
    errorMessage: null,
  },
  kokoro: {
    id: 'kokoro',
    label: 'Kokoro-82M-v1.1-zh（中英混排）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: 339_369_442,
    backend: undefined,
    errorMessage: null,
  },
};

function statusLabel(model: LocalModelStatus): string {
  switch (model.status) {
    case 'ready':
      return `已就绪 · ${formatBytes(model.cachedBytes)}`;
    case 'downloading':
      return `下载中 ${Math.round(model.progress * 100)}%`;
    case 'error':
      return '下载失败';
    default:
      return `未下载（约 ${formatBytes(model.estimatedBytes)}）`;
  }
}

export function App() {
  const [tab, setTab] = createSignal<'reader' | 'settings'>('reader');
  const [snapshot, setSnapshot] = createSignal<PlaybackSnapshot>(EMPTY_SNAPSHOT);
  const [settings, setSettings] = createSignal<WebReaderSettings>(DEFAULT_SETTINGS);
  const [modelStatuses, setModelStatuses] = createSignal<LocalModelStatusMap>(INITIAL_MODEL_STATUSES);
  const [sidecarTest, setSidecarTest] = createSignal<SidecarHealthResult | null>(null);
  const [testingSidecar, setTestingSidecar] = createSignal(false);

  const refreshModelStatuses = () => {
    void chrome.runtime
      .sendMessage({ type: 'GET_MODEL_STATUSES' } satisfies RuntimeMessage)
      .then((res: { ok?: boolean; statuses?: LocalModelStatusMap } | undefined) => {
        if (res?.statuses) setModelStatuses(res.statuses);
      })
      .catch(() => {});
  };

  onSettled(() => {
    void chrome.runtime
      .sendMessage({ type: 'GET_STATE' } satisfies RuntimeMessage)
      .then((res: { snapshot?: PlaybackSnapshot; settings?: WebReaderSettings } | undefined) => {
        if (res?.snapshot) setSnapshot(res.snapshot);
        if (res?.settings) setSettings(res.settings);
      })
      .catch(() => {});

    refreshModelStatuses();

    const onMessage = (message: RuntimeMessage) => {
      if (message.type === 'STATE_UPDATED') {
        setSnapshot(message.snapshot);
      } else if (message.type === 'MODEL_STATUS_UPDATED') {
        setModelStatuses(message.statuses);
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  });

  const isPlaying = () => snapshot().status === 'playing' || snapshot().status === 'loading';
  const skippedSet = () => new Set(snapshot().skippedBlockIds);

  const patchSettings = async (patch: Partial<WebReaderSettings>) => {
    const res = (await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      patch,
    } satisfies RuntimeMessage)) as { ok: boolean; settings?: WebReaderSettings } | undefined;
    if (res?.settings) setSettings(res.settings);
  };

  const runSidecarTest = async () => {
    setTestingSidecar(true);
    setSidecarTest(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'TEST_SIDECAR',
        config: settings().sidecar,
      } satisfies RuntimeMessage)) as SidecarHealthResult;
      setSidecarTest(res);
    } finally {
      setTestingSidecar(false);
    }
  };

  const triggerModelDownload = async (modelId: LocalModelId) => {
    setModelStatuses((prev) => ({
      ...prev,
      [modelId]: {
        ...prev[modelId],
        status: 'downloading',
        progress: Math.max(0.02, prev[modelId].progress),
        errorMessage: null,
      },
    }));
    const res = (await chrome.runtime
      .sendMessage({ type: 'DOWNLOAD_MODEL', modelId } satisfies RuntimeMessage)
      .catch(() => undefined)) as { ok?: boolean; statuses?: LocalModelStatusMap } | undefined;
    if (res?.statuses) setModelStatuses(res.statuses);
  };

  const triggerClearCache = async (modelId: LocalModelId | 'all') => {
    const res = (await chrome.runtime
      .sendMessage({ type: 'CLEAR_MODEL_CACHE', modelId } satisfies RuntimeMessage)
      .catch(() => undefined)) as { ok?: boolean; statuses?: LocalModelStatusMap } | undefined;
    if (res?.statuses) setModelStatuses(res.statuses);
  };

  const miliStatus = () => modelStatuses()['mili-tts'];
  const kokoroStatus = () => modelStatuses().kokoro;

  return (
    <div class="flex h-screen flex-col bg-zinc-950 text-zinc-100">
      <header class="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div>
          <h1 class="text-sm font-semibold tracking-tight text-white">WebReader</h1>
          <p class="text-[11px] text-zinc-400">
            {snapshot().activeEngine ? `当前引擎：${snapshot().activeEngine}` : '点击工具栏图标提取并朗读当前网页'}
          </p>
        </div>
        <div class="flex rounded-lg bg-zinc-900 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('reader')}
            class={[
              'rounded-md px-2.5 py-1 transition',
              {
                'bg-zinc-800 text-white': tab() === 'reader',
                'text-zinc-400 hover:text-zinc-200': tab() !== 'reader',
              },
            ]}
          >
            正文
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('settings');
              refreshModelStatuses();
            }}
            class={[
              'rounded-md px-2.5 py-1 transition',
              {
                'bg-zinc-800 text-white': tab() === 'settings',
                'text-zinc-400 hover:text-zinc-200': tab() !== 'settings',
              },
            ]}
          >
            引擎与设置
          </button>
        </div>
      </header>

      <Show when={snapshot().errorMessage || snapshot().noticeMessage}>
        <div
          class={[
            'border-b px-4 py-2 text-xs',
            {
              'border-red-800/60 bg-red-950/70 text-red-200': Boolean(snapshot().errorMessage),
              'border-amber-800/40 bg-amber-950/40 text-amber-200': !snapshot().errorMessage,
            },
          ]}
        >
          {snapshot().errorMessage || snapshot().noticeMessage}
        </div>
      </Show>

      <Show when={tab() === 'reader'}>
        <div class="flex items-center gap-2 border-b border-zinc-800/80 px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              const status = snapshot().status;
              if (status === 'playing' || status === 'loading') {
                chrome.runtime.sendMessage({ type: 'PAUSE_READING' } satisfies RuntimeMessage).catch(() => {});
              } else if (status === 'paused') {
                chrome.runtime.sendMessage({ type: 'RESUME_READING' } satisfies RuntimeMessage).catch(() => {});
              } else {
                chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {});
              }
            }}
            class="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            {isPlaying() ? '暂停' : '开始朗读'}
          </button>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: -1 } satisfies RuntimeMessage).catch(() => {})}
            class="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
          >
            上一段
          </button>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: 1 } satisfies RuntimeMessage).catch(() => {})}
            class="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
          >
            下一段
          </button>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
            class="ml-auto rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
          >
            重新提取
          </button>
        </div>

        <main class="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          <Show
            when={snapshot().document}
            fallback={
              <div class="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-400">
                <p class="mb-3">尚未提取当前网页正文。</p>
                <button
                  type="button"
                  onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
                  class="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-amber-400"
                >
                  提取并朗读当前页
                </button>
              </div>
            }
          >
            {(doc) => (
              <>
                <div class="pb-1">
                  <h2 class="text-sm font-semibold text-white">{doc().title}</h2>
                  <Show when={doc().byline}>
                    <p class="mt-0.5 text-[11px] text-zinc-400">{doc().byline}</p>
                  </Show>
                </div>

                <For each={doc().blocks}>
                  {(block) => (
                    <div
                      class={[
                        'group flex items-start gap-2 rounded-xl border p-2.5 text-xs leading-relaxed transition',
                        {
                          'border-amber-500/70 bg-amber-500/12 text-white': snapshot().currentBlockId === block.id,
                          'border-zinc-800/80 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700':
                            snapshot().currentBlockId !== block.id,
                          'opacity-45 line-through': skippedSet().has(block.id),
                        },
                      ]}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          chrome.runtime
                            .sendMessage({ type: 'JUMP_TO_BLOCK', blockId: block.id } satisfies RuntimeMessage)
                            .catch(() => {})
                        }
                        class="flex-1 text-left"
                      >
                        <Show when={block.isCode}>
                          <span class="mr-1.5 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                            CODE
                          </span>
                        </Show>
                        {block.text}
                      </button>

                      <button
                        type="button"
                        title={skippedSet().has(block.id) ? '恢复朗读此段' : '跳过此段'}
                        onClick={() =>
                          chrome.runtime
                            .sendMessage({ type: 'TOGGLE_SKIP_BLOCK', blockId: block.id } satisfies RuntimeMessage)
                            .catch(() => {})
                        }
                        class="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                      >
                        {skippedSet().has(block.id) ? '恢复' : '跳过'}
                      </button>
                    </div>
                  )}
                </For>
              </>
            )}
          </Show>
        </main>
      </Show>

      <Show when={tab() === 'settings'}>
        <main class="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-xs">
          <section class="space-y-2.5">
            <h2 class="font-semibold text-zinc-200">语音引擎路由</h2>
            <select
              value={settings().routingMode}
              onChange={(e) => void patchSettings({ routingMode: e.currentTarget.value as TtsRoutingMode })}
              class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="auto">自动路由（本机 Sidecar 优先 → 端侧模型 → Web Speech）</option>
              <option value="mili-tts">端侧 mili-tts（纯中文极速，~7 MB WASM）</option>
              <option value="kokoro">端侧 Kokoro-82M-v1.1-zh（中英混排，WebGPU / WASM）</option>
              <option value="sidecar">仅本机 / 远程 Sidecar（OpenAI /v1/audio/speech）</option>
              <option value="web-speech">仅系统 Web Speech（零下载兜底）</option>
            </select>
          </section>

          <section class="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <div>
              <h2 class="font-semibold text-zinc-200">端侧离线模型（浏览器内运行）</h2>
              <p class="text-[11px] text-zinc-400">
                权重首次按需下载并缓存到本地 OPFS / Cache API，无需启动本机 Sidecar。
              </p>
            </div>

            {/* mili-tts card */}
            <div class="space-y-2 rounded-lg border border-zinc-800/90 bg-zinc-950/70 p-2.5">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-1.5">
                    <span class="font-medium text-zinc-100">mili-tts（中文极速）</span>
                    <span class="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                      WASM SIMD
                    </span>
                  </div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">{statusLabel(miliStatus())}</p>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={miliStatus().status === 'downloading'}
                    onClick={() => void triggerModelDownload('mili-tts')}
                    class="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {miliStatus().status === 'ready'
                      ? '已缓存'
                      : miliStatus().status === 'downloading'
                        ? '下载中…'
                        : '下载 (~7 MB)'}
                  </button>
                  <Show when={miliStatus().cachedBytes > 0}>
                    <button
                      type="button"
                      onClick={() => void triggerClearCache('mili-tts')}
                      class="rounded-md border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      清除
                    </button>
                  </Show>
                </div>
              </div>

              <Show when={miliStatus().status === 'downloading'}>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    class="h-full bg-amber-500 transition-all"
                    style={{ width: `${Math.max(4, Math.round(miliStatus().progress * 100))}%` }}
                  />
                </div>
              </Show>

              <Show when={miliStatus().errorMessage}>
                <p class="text-[11px] text-red-400">{miliStatus().errorMessage}</p>
              </Show>

              <label class="block space-y-1">
                <span class="text-[11px] text-zinc-400">中文音色</span>
                <select
                  value={settings().localModels.miliVoice}
                  onChange={(e) => {
                    const miliVoice = e.currentTarget.value as MiliVoiceId;
                    void patchSettings({
                      localModels: { ...settings().localModels, miliVoice },
                    }).then(() => refreshModelStatuses());
                  }}
                  class="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100"
                >
                  <For each={MILI_VOICES}>
                    {(voice) => <option value={voice.id}>{voice.label}</option>}
                  </For>
                </select>
              </label>
            </div>

            {/* Kokoro-82M-v1.1-zh card */}
            <div class="space-y-2 rounded-lg border border-zinc-800/90 bg-zinc-950/70 p-2.5">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-1.5">
                    <span class="font-medium text-zinc-100">Kokoro-82M-v1.1-zh（中英混排）</span>
                    <Show when={kokoroStatus().backend}>
                      <span class="rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        {kokoroStatus().backend}
                      </span>
                    </Show>
                  </div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">{statusLabel(kokoroStatus())}</p>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={kokoroStatus().status === 'downloading'}
                    onClick={() => void triggerModelDownload('kokoro')}
                    class="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {kokoroStatus().status === 'ready'
                      ? '已缓存'
                      : kokoroStatus().status === 'downloading'
                        ? '下载中…'
                        : `下载 (~${formatBytes(kokoroStatus().estimatedBytes)})`}
                  </button>
                  <Show when={kokoroStatus().cachedBytes > 0}>
                    <button
                      type="button"
                      onClick={() => void triggerClearCache('kokoro')}
                      class="rounded-md border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      清除
                    </button>
                  </Show>
                </div>
              </div>

              <Show when={kokoroStatus().status === 'downloading'}>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    class="h-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.max(4, Math.round(kokoroStatus().progress * 100))}%` }}
                  />
                </div>
              </Show>

              <Show when={kokoroStatus().errorMessage}>
                <p class="text-[11px] text-red-400">{kokoroStatus().errorMessage}</p>
              </Show>

              <div class="grid grid-cols-2 gap-2">
                <label class="block space-y-1">
                  <span class="text-[11px] text-zinc-400">默认音色</span>
                  <select
                    value={settings().localModels.kokoroVoice}
                    onChange={(e) =>
                      void patchSettings({
                        localModels: {
                          ...settings().localModels,
                          kokoroVoice: e.currentTarget.value,
                        },
                      })
                    }
                    class="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100"
                  >
                    <For each={KOKORO_VOICES}>
                      {(voice) => <option value={voice.id}>{voice.label}</option>}
                    </For>
                  </select>
                </label>

                <label class="block space-y-1">
                  <span class="text-[11px] text-zinc-400">推理后端</span>
                  <select
                    value={settings().localModels.kokoroDevice}
                    onChange={(e) => {
                      const kokoroDevice = e.currentTarget.value as KokoroDevicePreference;
                      void patchSettings({
                        localModels: {
                          ...settings().localModels,
                          kokoroDevice,
                        },
                      }).then(() => refreshModelStatuses());
                    }}
                    class="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100"
                  >
                    <option value="auto">自动（WebGPU FP32 优先）</option>
                    <option value="webgpu">WebGPU (FP32, ~324 MB)</option>
                    <option value="wasm">WASM CPU (Q8, ~121 MB)</option>
                  </select>
                </label>
              </div>
            </div>
          </section>

          <section class="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <div class="flex items-center justify-between">
              <div>
                <h2 class="font-semibold text-zinc-200">本机 Sidecar（OpenAI 兼容）</h2>
                <p class="text-[11px] text-zinc-400">支持 Apple Silicon mlx-audio / OmniVoice / VoxCPM2</p>
              </div>
              <label class="flex cursor-pointer items-center gap-1.5 text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings().sidecar.enabled}
                  onChange={(e) =>
                    void patchSettings({
                      sidecar: { ...settings().sidecar, enabled: e.currentTarget.checked },
                    })
                  }
                />
                启用
              </label>
            </div>

            <div class="space-y-1.5">
              <button
                type="button"
                onClick={() =>
                  void patchSettings({
                    sidecar: { ...MLX_KOKORO_SIDECAR_PRESET, enabled: true },
                  })
                }
                class="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-left text-[11px] text-emerald-200 hover:bg-emerald-500/20"
              >
                M1 极速推荐：mlx-audio + Kokoro-82M（实测 4× 实时，零停顿）
              </button>

              <button
                type="button"
                onClick={() =>
                  void patchSettings({
                    sidecar: { ...MLX_QWEN3_SIDECAR_PRESET, enabled: true },
                  })
                }
                class="w-full rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-left text-[11px] text-amber-200 hover:bg-amber-500/20"
              >
                高表现力（Pro/Max 推荐）：mlx-audio + Qwen3-TTS-0.6B
              </button>
            </div>

            <label class="block space-y-1">
              <span class="text-zinc-400">Base URL</span>
              <input
                type="text"
                value={settings().sidecar.baseUrl}
                onInput={(e) =>
                  void patchSettings({
                    sidecar: { ...settings().sidecar, baseUrl: e.currentTarget.value },
                  })
                }
                placeholder="http://127.0.0.1:8000/v1"
                class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
              />
            </label>

            <div class="grid grid-cols-2 gap-2">
              <label class="block space-y-1">
                <span class="text-zinc-400">Model</span>
                <input
                  type="text"
                  value={settings().sidecar.model}
                  onInput={(e) =>
                    void patchSettings({
                      sidecar: { ...settings().sidecar, model: e.currentTarget.value },
                    })
                  }
                  class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                />
              </label>

              <label class="block space-y-1">
                <span class="text-zinc-400">Voice</span>
                <input
                  type="text"
                  value={settings().sidecar.voice}
                  onInput={(e) =>
                    void patchSettings({
                      sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                    })
                  }
                  class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                />
              </label>
            </div>

            <label class="block space-y-1">
              <span class="text-zinc-400">API Key（本机服务可留空）</span>
              <input
                type="password"
                value={settings().sidecar.apiKey}
                onInput={(e) =>
                  void patchSettings({
                    sidecar: { ...settings().sidecar, apiKey: e.currentTarget.value },
                  })
                }
                class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
              />
            </label>

            <div class="flex items-center gap-2">
              <button
                type="button"
                disabled={testingSidecar()}
                onClick={() => void runSidecarTest()}
                class="rounded-lg bg-zinc-800 px-3 py-1.5 font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
              >
                {testingSidecar() ? '检测中…' : '测试连通性'}
              </button>
              <Show when={sidecarTest()}>
                {(result) => (
                  <span
                    class={[
                      'text-[11px]',
                      {
                        'text-emerald-400': result().ok,
                        'text-red-400': !result().ok,
                      },
                    ]}
                  >
                    {result().message}
                  </span>
                )}
              </Show>
            </div>
          </section>

          <section class="space-y-3">
            <h2 class="font-semibold text-zinc-200">朗读与过滤偏好</h2>

            <label class="block space-y-1">
              <div class="flex justify-between text-zinc-400">
                <span>朗读语速</span>
                <span class="text-zinc-200">{settings().playbackRate.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min="0.75"
                max="2.0"
                step="0.05"
                value={settings().playbackRate}
                onInput={(e) => {
                  const rate = Number(e.currentTarget.value);
                  void patchSettings({ playbackRate: rate });
                  chrome.runtime.sendMessage({ type: 'SET_PLAYBACK_RATE', rate } satisfies RuntimeMessage).catch(() => {});
                }}
                class="w-full accent-amber-500"
              />
            </label>

            <label class="block space-y-1">
              <span class="text-zinc-400">代码块朗读策略</span>
              <select
                value={settings().codeBlockPolicy}
                onChange={(e) =>
                  void patchSettings({ codeBlockPolicy: e.currentTarget.value as CodeBlockPolicy })
                }
                class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              >
                <option value="placeholder">读简短提示（“此处有一段代码示例，已跳过”）</option>
                <option value="skip">完全跳过代码块</option>
                <option value="read">逐行朗读代码</option>
              </select>
            </label>
          </section>
        </main>
      </Show>
    </div>
  );
}
