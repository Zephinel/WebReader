import type {
  PlaybackStatus,
  TtsProviderId,
  TtsRoutingMode,
  UiLanguageSetting,
  UiLocale,
} from './types';

/**
 * Resolves the active UI locale (`'zh'` or `'en'`) from the user's language setting.
 * In `'auto'` mode, checks `chrome.i18n.getUILanguage()` or `navigator.language`, defaulting
 * to `'zh'` in Node/Vitest environments without an explicit hint so unit tests stay deterministic.
 */
export function resolveUiLocale(
  setting: UiLanguageSetting | undefined = 'auto',
  browserLangHint?: string,
): UiLocale {
  if (setting === 'zh' || setting === 'en') return setting;
  let raw = browserLangHint;
  if (raw === undefined) {
    if (typeof chrome !== 'undefined') {
      try {
        if (typeof chrome.i18n?.getUILanguage === 'function') {
          raw = chrome.i18n.getUILanguage();
        }
      } catch {
        // Ignore invalidated extension context after extension reload.
      }
    }
    if (raw === undefined) {
      if (typeof navigator !== 'undefined' && typeof process === 'undefined') {
        raw = navigator.language;
      } else {
        return 'zh';
      }
    }
  }
  return raw.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function pickLocaleText(locale: UiLocale, zh: string, en: string): string {
  return locale === 'en' ? en : zh;
}

export interface UiMessages {
  routingModes: Record<TtsRoutingMode, string>;
  engineShort: Record<TtsProviderId, string>;
  engineFriendly: Record<TtsProviderId, string>;
  statusPhase: Record<PlaybackStatus, string>;

  common: {
    networkError: string;
    connectionTimeout: string;
    unknownError: string;
    closeNotice: string;
    delete: string;
    download: string;
    recommended: string;
    custom: string;
    current: string;
    localOnlyKeyHint: string;
    localShort: string;
  };

  header: {
    tabReader: string;
    tabSettings: string;
    switchToLight: string;
    switchToDark: string;
  };

  floating: {
    fabTitle: string;
    fabAriaLabel: string;
    preparing: string;
    synthesizingSuffix: string;
    extracting: string;
    prevParagraph: string;
    nextParagraph: string;
    pauseReading: string;
    startOrResumeReading: string;
    stopReading: string;
    cycleRate: string;
    openSidePanelTitle: string;
    openSidePanelButton: string;
    stopAndCollapse: string;
  };

  reader: {
    pause: string;
    resume: string;
    startReading: string;
    prevParagraph: string;
    nextParagraph: string;
    aiFilter: string;
    aiFiltering: string;
    aiFilterTitle: string;
    restore: string;
    restoreTitle: string;
    reExtract: string;
    emptyPrompt: string;
    hiddenFiltered: (count: number) => string;
    hideFiltered: (count: number) => string;
    badgeCode: string;
    badgeTable: string;
    badgeAiSkipped: (reason?: string) => string;
    badgeAiSummary: string;
    spokenPrefix: (text: string) => string;
    restoreBlockTitle: string;
    skipBlockTitle: string;
    restoreBlock: string;
    skipBlock: string;
    loadMore: (remaining: number) => string;
    expandAll: string;
  };

  settings: {
    appearanceTitle: string;
    themeLabel: string;
    themeSystem: string;
    themeLight: string;
    themeDark: string;
    languageLabel: string;
    languageAuto: string;
    languageZh: string;
    languageEn: string;

    voiceModeTitle: string;
    autoDesc: string;
    autoBadgeLocalOnline: string;
    autoBadgeOfflineReady: string;
    autoBadgeSystem: string;
    autoQuickDownloadMili: string;
    downloadingOfflineZh: string;

    offlineZhDesc: string;
    offlineBiDesc: string;
    readyWithSize: (size: string) => string;
    downloadWithSize: (size: string) => string;
    deleteCachedModelTitle: string;
    deleteMiliTitle: string;
    deleteKokoroTitle: string;

    localAccelDescMac: string;
    localAccelDescOther: string;
    connected: string;
    notStarted: string;
    checking: string;

    cloudTtsDesc: string;
    cloudBadgePending: string;
    cloudBadgeKeySet: string;
    cloudBadgeConfigured: string;
    cloudBadgeAgreement: string;
    agree: string;
    cloudTtsAgreement: (destination: string) => string;
    aiFilterAgreement: (destination: string) => string;

    sectionLocalPreset: string;
    sectionCloudConfig: string;
    sectionVoice: string;

    providerLabel: string;
    endpointUrlOpenAiLabel: string;
    apiKeyLocalLabel: string;
    modelLabel: string;
    customModelOption: string;
    customModelPlaceholder: string;
    customCloudModelPlaceholder: string;
    voiceLabel: string;
    voiceIdLabel: string;
    voiceIdOptionalPlaceholder: string;
    customVoiceOption: string;
    customVoiceDashscopePlaceholder: string;
    customVoiceStepfunPlaceholder: string;
    customVoiceSiliconflowPlaceholder: string;
    customVoiceDeepinfraPlaceholder: string;
    customVoiceGenericPlaceholder: string;
    testAndPreview: string;
    testingPreview: string;
    cloudPermissionDenied: string;

    presetFastTitle: string;
    presetFastSubMac: string;
    presetFastSubOther: string;
    presetExpressiveTitle: string;
    presetExpressiveSubMac: string;
    presetExpressiveSubOther: string;
    localVoiceLabel: string;
    quickStartMac: string;
    quickStartOther: string;
    quickStartOtherCpuPrefix: string;
    quickStartOtherCpuMid: string;
    quickStartOtherCpuSuffix: string;

    localVoiceActiveLabel: (model: string) => string;
    offlineZhVoiceLabel: string;
    offlineBiVoiceLabel: string;

    speedTitle: string;

    aiDrawerTitle: string;
    aiAutoTag: string;
    aiDrawerDesc: string;
    aiGroupLocal: string;
    aiGroupCloud: string;
    aiGroupCustom: string;
    endpointUrlLabel: string;
    backToModelList: string;
    enterModelIdPlaceholder: string;
    apiKeyLabel: string;
    autoRefineCheckbox: string;
    rewriteComplexCheckbox: string;
    testAvailability: string;
    downloadGeminiNano: string;
    downloadingPct: (pct: number) => string;
    geminiNanoNote: string;
    geminiNanoManaged: string;
    manageOrDelete: string;
    llmPermissionDenied: string;

    advancedDrawerTitle: string;
    resetDefaults: string;
    codePolicyLabel: string;
    codePolicyPlaceholder: string;
    codePolicySkip: string;
    codePolicyRead: string;
    offlineCacheTitle: string;
    deleteAllWithSize: (size: string) => string;
    offlineZhCacheRow: (size: string) => string;
    offlineBiCacheRow: (size: string, backend?: string) => string;
    kokoroBackendLabel: string;
    kokoroBackendAuto: string;
    kokoroBackendWebgpu: string;
    kokoroBackendWasm: string;
    localServiceParamsTitle: string;
    preferLocalInAuto: string;
    apiKeyOptionalLocalLabel: string;
    testConnection: string;

    cacheDeletedNotice: (targetLabel: string, freedSize?: string) => string;
    cacheTargetAll: string;
    cacheTargetMili: string;
    cacheTargetKokoro: string;
  };

  runtime: {
    idleStatusHint: (modeLabel: string) => string;
    autoStatusLine: (engine: string, backendSuffix: string, phase: string) => string;
    fixedStatusLine: (modeLabel: string, backendSuffix: string, phase: string) => string;
    synthesisFallback: (reason: string) => string;
    switchingAuto: string;
    switchingLocal: (modelTag?: string | null) => string;
    switchingCloud: (model?: string) => string;
    switchingEngine: (friendlyEngine: string) => string;
    switchedToEngine: (friendlyEngine: string) => string;
    readyUsingEngine: (friendlyEngine: string) => string;
    preparingProgress: (friendlyEngine: string, pct: number, usingSystemFallback: boolean) => string;
    readyNextSentence: (friendlyEngine: string) => string;
    prepareFailed: (friendlyEngine: string, reason: string) => string;

    noReadableContent: string;
    extractionFailed: string;
    chromeAiRefineFailed: string;
    aiConnecting: string;
    aiRefiningBatch: (current: number, total: number, isChromeAi: boolean) => string;
    aiRefineFailed: (msg: string) => string;
    aiRefineNoContent: string;
    aiRefineDoneSkipped: (count: number) => string;
    aiRefineDoneRewritten: (count: number) => string;
    aiRefineDoneSummary: (parts: string[]) => string;
    aiRefineDoneClean: string;
    aiRestored: string;
    cloudConfiguredNotice: string;
    noActiveTab: string;
    cannotOpenSidePanel: string;

    routerNoSystemVoice: string;
    routerPreparingBg: (label: string) => string;
    routerSystemVoiceUnsupported: string;
    routerLocalOffline: string;
    routerCloudIncomplete: string;
    routerCloudAgreement: string;
    unencryptedAddress: string;
    agreementMissing: string;
    routerEngineNotReady: (label: string) => string;

    codePlaceholderSpeech: string;
  };
}

export const MESSAGES: Record<UiLocale, UiMessages> = {
  zh: {
    routingModes: {
      auto: '智能自动',
      'mili-tts': '离线中文',
      kokoro: '离线双语',
      sidecar: '本机加速',
      'cloud-tts': '云端 TTS',
      'web-speech': '系统语音',
    },
    engineShort: {
      sidecar: '本机加速',
      'cloud-tts': '云端 TTS',
      'mili-tts': 'mili-tts',
      kokoro: 'Kokoro',
      'web-speech': '系统语音',
    },
    engineFriendly: {
      sidecar: '本机加速',
      'cloud-tts': '云端 TTS',
      'mili-tts': '离线中文 (mili-tts)',
      kokoro: '离线双语 (Kokoro)',
      'web-speech': '系统语音',
    },
    statusPhase: {
      idle: '待机',
      extracting: '提取正文…',
      loading: '合成中…',
      playing: '朗读中',
      paused: '已暂停',
      error: '出错',
    },

    common: {
      networkError: '网络异常',
      connectionTimeout: '连接超时',
      unknownError: '未知错误',
      closeNotice: '关闭提示',
      delete: '删除',
      download: '下载',
      recommended: '推荐',
      custom: '自定义',
      current: '当前',
      localOnlyKeyHint: '仅保存在本机浏览器',
      localShort: '本机',
    },

    header: {
      tabReader: '正文',
      tabSettings: '设置',
      switchToLight: '切换为浅色模式',
      switchToDark: '切换为深色模式',
    },

    floating: {
      fabTitle: '朗读当前网页 (WebReader)',
      fabAriaLabel: '朗读当前网页',
      preparing: '准备中',
      synthesizingSuffix: '合成中',
      extracting: '提取中…',
      prevParagraph: '上一段',
      nextParagraph: '下一段',
      pauseReading: '暂停朗读',
      startOrResumeReading: '开始/继续朗读',
      stopReading: '结束朗读',
      cycleRate: '切换语速',
      openSidePanelTitle: '展开侧边栏（查看正文与设置）',
      openSidePanelButton: '正文',
      stopAndCollapse: '停止并收起为悬浮按钮',
    },

    reader: {
      pause: '暂停',
      resume: '继续',
      startReading: '开始朗读',
      prevParagraph: '上一段',
      nextParagraph: '下一段',
      aiFilter: 'AI 精筛',
      aiFiltering: '精筛中…',
      aiFilterTitle: '用 AI 过滤广告/推广并口语化代码与表格',
      restore: '还原',
      restoreTitle: '还原为 AI 精筛前的原始正文',
      reExtract: '重新提取',
      emptyPrompt: '点击「开始朗读」，正文会显示在这里',
      hiddenFiltered: (count) => `已隐藏 ${count} 段`,
      hideFiltered: (count) => `隐藏已过滤 (${count})`,
      badgeCode: '代码',
      badgeTable: '表格',
      badgeAiSkipped: (reason) => `AI 过滤 · ${reason || '噪音'}`,
      badgeAiSummary: 'AI 口语摘要',
      spokenPrefix: (text) => `朗读版：${text}`,
      restoreBlockTitle: '恢复朗读此段',
      skipBlockTitle: '跳过此段',
      restoreBlock: '恢复',
      skipBlock: '跳过',
      loadMore: (remaining) => `加载更多（剩余 ${remaining} 段）`,
      expandAll: '展开全部',
    },

    settings: {
      appearanceTitle: '外观与语言',
      themeLabel: '外观主题',
      themeSystem: '跟随系统',
      themeLight: '浅色',
      themeDark: '深色',
      languageLabel: '界面语言',
      languageAuto: '跟随浏览器',
      languageZh: '中文',
      languageEn: 'English',

      voiceModeTitle: '语音方案',
      autoDesc: '优先本机加速，其次离线语音，最后系统语音',
      autoBadgeLocalOnline: '本机在线',
      autoBadgeOfflineReady: '离线已就绪',
      autoBadgeSystem: '系统语音',
      autoQuickDownloadMili: '下载离线中文语音（约 7 MB）',
      downloadingOfflineZh: '正在下载离线中文语音…',

      offlineZhDesc: 'mili-tts · 约 7 MB · 适合中文文章',
      offlineBiDesc: 'Kokoro-82M · 适合中英混排长文',
      readyWithSize: (size) => `已就绪 · ${size}`,
      downloadWithSize: (size) => `下载 (${size})`,
      deleteCachedModelTitle: '删除已缓存的模型文件',
      deleteMiliTitle: '删除本地缓存的 mili-tts 模型',
      deleteKokoroTitle: '删除本地缓存的 Kokoro 模型',

      localAccelDescMac: 'macOS · mlx-audio · 需 Apple Silicon',
      localAccelDescOther: 'Windows / Linux · Kokoro-FastAPI (CUDA/CPU)',
      connected: '已连接',
      notStarted: '未启动',
      checking: '检测中…',

      cloudTtsDesc: 'Qwen / CosyVoice2 / Kokoro / Fish · 需手动选用',
      cloudBadgePending: '待配置',
      cloudBadgeKeySet: '已填 Key',
      cloudBadgeConfigured: '已配置',
      cloudBadgeAgreement: '待同意',
      agree: '同意',
      cloudTtsAgreement: (destination) => `朗读时，网页正文会发送给${destination}。`,
      aiFilterAgreement: (destination) => `AI 精筛时，网页的标题、网址和正文会发送给${destination}。`,

      sectionLocalPreset: '本机模型预设',
      sectionCloudConfig: '云端 TTS 配置',
      sectionVoice: '音色',

      providerLabel: '服务商',
      endpointUrlOpenAiLabel: '接口地址（兼容 OpenAI /v1/audio/speech）',
      apiKeyLocalLabel: 'API Key（仅保存在本机浏览器）',
      modelLabel: '模型',
      customModelOption: '自定义模型名…',
      customModelPlaceholder: '输入自定义模型 ID',
      customCloudModelPlaceholder: '例如 qwen-audio-4-tts / kokoro',
      voiceLabel: '音色',
      voiceIdLabel: '音色 ID',
      voiceIdOptionalPlaceholder: '音色 ID（可选）',
      customVoiceOption: '自定义音色 ID…',
      customVoiceDashscopePlaceholder: '输入百炼音色 ID（如 longanlingxin_v4）',
      customVoiceStepfunPlaceholder: '输入阶跃星辰音色 ID（如 nuanxinlizi）',
      customVoiceSiliconflowPlaceholder: '输入硅基流动音色 ID（如 anna 或 speech:my-voice）',
      customVoiceDeepinfraPlaceholder: '输入 DeepInfra 音色 ID（如 zf_xiaoxiao / Vivian）',
      customVoiceGenericPlaceholder: '输入平台音色 ID',
      testAndPreview: '测试并试听',
      testingPreview: '合成试听中…',
      cloudPermissionDenied: '未授予该云端域名的访问权限，请允许后重试',

      presetFastTitle: '快速（推荐）',
      presetFastSubMac: 'Kokoro-82M · M1 4×实时',
      presetFastSubOther: 'Kokoro-FastAPI · :8880',
      presetExpressiveTitle: '高表现力',
      presetExpressiveSubMac: 'Qwen3-TTS · Pro/Max',
      presetExpressiveSubOther: 'Qwen3-TTS · CUDA :8000',
      localVoiceLabel: '本机音色',
      quickStartMac: 'macOS Apple Silicon 快速启动本机 mlx-audio：',
      quickStartOther: 'Windows / Linux 快速启动本机 Kokoro-FastAPI：',
      quickStartOtherCpuPrefix: '无 NVIDIA 显卡可改用 ',
      quickStartOtherCpuMid: '，或运行仓库内的 ',
      quickStartOtherCpuSuffix: '。',

      localVoiceActiveLabel: (model) => `本机音色（当前生效 · ${model}）`,
      offlineZhVoiceLabel: '离线中文音色',
      offlineBiVoiceLabel: '离线双语音色',

      speedTitle: '朗读语速',

      aiDrawerTitle: 'AI 正文精筛（可选）',
      aiAutoTag: ' · 自动',
      aiDrawerDesc:
        '过滤正文内嵌软广、导流和噪音，并可为代码块/表格生成口语摘要。默认按需在「正文」页点击触发。',
      aiGroupLocal: '本地免费（零外发）',
      aiGroupCloud: '常见云端（填 Key 选模型即可）',
      aiGroupCustom: '高级',
      endpointUrlLabel: '接口地址',
      backToModelList: '返回列表选择',
      enterModelIdPlaceholder: '输入模型 ID（如 qwen2.5:7b）',
      apiKeyLabel: 'API Key',
      autoRefineCheckbox: '提取页面后自动执行 AI 精筛',
      rewriteComplexCheckbox: '代码块与表格生成口语化摘要',
      testAvailability: '测试可用性',
      downloadGeminiNano: '下载 Gemini Nano',
      downloadingPct: (pct) => `下载中 ${pct}%`,
      geminiNanoNote:
        '注：Chrome 内置 Gemini Nano 目前官方支持英/日/欧语，中文复杂网页精筛建议改用 OpenCode Go / DeepSeek / 本机 Ollama。',
      geminiNanoManaged: 'Gemini Nano 由 Chrome 全局管理',
      manageOrDelete: '管理/删除',
      llmPermissionDenied: '未授予该域名的访问权限，请允许后重试',

      advancedDrawerTitle: '高级设置与缓存',
      resetDefaults: '恢复推荐默认',
      codePolicyLabel: '代码块朗读策略',
      codePolicyPlaceholder: '读简短提示（“此处有一段代码示例，已跳过”）',
      codePolicySkip: '完全跳过代码块',
      codePolicyRead: '逐行朗读代码',
      offlineCacheTitle: '离线模型缓存',
      deleteAllWithSize: (size) => `删除全部 (${size})`,
      offlineZhCacheRow: (size) => `离线中文 (mili-tts)：${size}`,
      offlineBiCacheRow: (size, backend) =>
        `离线双语 (Kokoro)：${size}${backend ? ` (${backend})` : ''}`,
      kokoroBackendLabel: 'Kokoro 推理后端',
      kokoroBackendAuto: '自动（WebGPU FP32 优先）',
      kokoroBackendWebgpu: 'WebGPU (FP32, ~324 MB)',
      kokoroBackendWasm: 'WASM CPU (FP32, ~324 MB)',
      localServiceParamsTitle: '本机加速服务参数',
      preferLocalInAuto: '智能自动时优先连接',
      apiKeyOptionalLocalLabel: 'API Key（本机可留空）',
      testConnection: '测试连接',

      cacheDeletedNotice: (targetLabel, freedSize) =>
        `已删除 ${targetLabel}${freedSize ? `（释放 ${freedSize}）` : ''}`,
      cacheTargetAll: '全部离线模型',
      cacheTargetMili: '离线中文模型 (mili-tts)',
      cacheTargetKokoro: '离线双语模型 (Kokoro)',
    },

    runtime: {
      idleStatusHint: (modeLabel) => `${modeLabel} · 待机`,
      autoStatusLine: (engine, backendSuffix, phase) =>
        `智能自动 → ${engine}${backendSuffix} · ${phase}`,
      fixedStatusLine: (modeLabel, backendSuffix, phase) =>
        `${modeLabel}${backendSuffix} · ${phase}`,
      synthesisFallback: (reason) => `合成失败：${reason}，已改用系统语音`,
      switchingAuto: '已切回智能自动模式，正在分配最佳语音引擎…',
      switchingLocal: (modelTag) =>
        modelTag ? `正在切换至本机加速 (${modelTag})…` : '正在切换至本机加速…',
      switchingCloud: (model) =>
        model ? `正在切换至云端 TTS (${model})…` : '正在切换至云端 TTS…',
      switchingEngine: (friendlyEngine) => `正在切换至 ${friendlyEngine}…`,
      switchedToEngine: (friendlyEngine) => `已切换至 ${friendlyEngine}`,
      readyUsingEngine: (friendlyEngine) => `已就绪 · 当前使用 ${friendlyEngine}`,
      preparingProgress: (friendlyEngine, pct, usingSystemFallback) =>
        `正在准备 ${friendlyEngine} (${pct}%)${usingSystemFallback ? ' · 暂用系统语音朗读' : ''}`,
      readyNextSentence: (friendlyEngine) => `${friendlyEngine} 已就绪，下一句自动切换`,
      prepareFailed: (friendlyEngine, reason) => `${friendlyEngine} 准备失败：${reason}`,

      noReadableContent: '当前页面未提取到可朗读的正文',
      extractionFailed: '页面正文提取失败',
      chromeAiRefineFailed: 'Chrome 内置 AI 精筛失败',
      aiConnecting: '正在连接 Chrome 内置 AI…',
      aiRefiningBatch: (current, total, isChromeAi) =>
        isChromeAi
          ? `正在用 Chrome 内置 AI 精筛 (${current}/${total})…`
          : `正在用 AI 精筛正文 (${current}/${total})…`,
      aiRefineFailed: (msg) => `AI 精筛未完成：${msg}`,
      aiRefineNoContent: '当前页面尚未提取正文，请先提取再精筛',
      aiRefineDoneSkipped: (count) => `跳过 ${count} 段噪音`,
      aiRefineDoneRewritten: (count) => `口语化 ${count} 段代码/表格`,
      aiRefineDoneSummary: (parts) => `AI 精筛完成：${parts.join('，')}`,
      aiRefineDoneClean: 'AI 精筛完成：正文很干净，未发现明显广告噪音',
      aiRestored: '已还原为原始提取正文',
      cloudConfiguredNotice: '云端 TTS 已配置完成，点击「开始朗读」即可生效',
      noActiveTab: '未找到活动标签页',
      cannotOpenSidePanel: '无法获取当前标签页，无法打开侧边栏',

      routerNoSystemVoice: '系统语音引擎不可用',
      routerPreparingBg: (label) => `正在准备 ${label}，暂用系统语音`,
      routerSystemVoiceUnsupported: '当前浏览器不支持系统语音朗读',
      routerLocalOffline: '本机加速未连接，已改用系统语音',
      routerCloudIncomplete: '云端 TTS 未配置完整，已改用系统语音',
      routerCloudAgreement: '你还没有同意把正文发送给云端 TTS，已改用系统语音。可在「设置」中同意',
      unencryptedAddress:
        '用 http:// 连接别的电脑不加密，别人可能看到正文和 API Key，所以不会发送。请改用 https:// 或本机地址',
      agreementMissing: '请先在「设置」中同意把网页内容发送给这个服务商',
      routerEngineNotReady: (label) => `${label} 尚未就绪，已改用系统语音`,

      codePlaceholderSpeech: '此处有一段代码示例，已跳过。',
    },
  },

  en: {
    routingModes: {
      auto: 'Smart Auto',
      'mili-tts': 'Offline Chinese',
      kokoro: 'Offline Bilingual',
      sidecar: 'Local Acceleration',
      'cloud-tts': 'Cloud TTS',
      'web-speech': 'System Voice',
    },
    engineShort: {
      sidecar: 'Local',
      'cloud-tts': 'Cloud TTS',
      'mili-tts': 'mili-tts',
      kokoro: 'Kokoro',
      'web-speech': 'System Voice',
    },
    engineFriendly: {
      sidecar: 'Local Acceleration',
      'cloud-tts': 'Cloud TTS',
      'mili-tts': 'Offline Chinese (mili-tts)',
      kokoro: 'Offline Bilingual (Kokoro)',
      'web-speech': 'System Voice',
    },
    statusPhase: {
      idle: 'Idle',
      extracting: 'Extracting…',
      loading: 'Synthesizing…',
      playing: 'Reading',
      paused: 'Paused',
      error: 'Error',
    },

    common: {
      networkError: 'Network error',
      connectionTimeout: 'Connection timed out',
      unknownError: 'Unknown error',
      closeNotice: 'Dismiss notice',
      delete: 'Delete',
      download: 'Download',
      recommended: 'Recommended',
      custom: 'Custom',
      current: 'Current',
      localOnlyKeyHint: 'Stored locally in browser only',
      localShort: 'Local',
    },

    header: {
      tabReader: 'Article',
      tabSettings: 'Settings',
      switchToLight: 'Switch to light theme',
      switchToDark: 'Switch to dark theme',
    },

    floating: {
      fabTitle: 'Read this page aloud (WebReader)',
      fabAriaLabel: 'Read this page aloud',
      preparing: 'Preparing',
      synthesizingSuffix: 'Synthesizing',
      extracting: 'Extracting…',
      prevParagraph: 'Previous paragraph',
      nextParagraph: 'Next paragraph',
      pauseReading: 'Pause reading',
      startOrResumeReading: 'Start or resume reading',
      stopReading: 'Stop reading',
      cycleRate: 'Change speed',
      openSidePanelTitle: 'Open side panel (article & settings)',
      openSidePanelButton: 'Article',
      stopAndCollapse: 'Stop and collapse',
    },

    reader: {
      pause: 'Pause',
      resume: 'Resume',
      startReading: 'Start Reading',
      prevParagraph: 'Prev',
      nextParagraph: 'Next',
      aiFilter: 'AI Filter',
      aiFiltering: 'Filtering…',
      aiFilterTitle: 'Filter ads and promos, and summarize code or tables for speech',
      restore: 'Restore',
      restoreTitle: 'Restore original article before AI Filter',
      reExtract: 'Re-extract',
      emptyPrompt: 'Click Start Reading to show the article here',
      hiddenFiltered: (count) => `${count} hidden`,
      hideFiltered: (count) => `Hide filtered (${count})`,
      badgeCode: 'Code',
      badgeTable: 'Table',
      badgeAiSkipped: (reason) => `AI Skipped · ${reason || 'Noise'}`,
      badgeAiSummary: 'AI Spoken Summary',
      spokenPrefix: (text) => `Spoken: ${text}`,
      restoreBlockTitle: 'Restore this paragraph',
      skipBlockTitle: 'Skip this paragraph',
      restoreBlock: 'Restore',
      skipBlock: 'Skip',
      loadMore: (remaining) => `Load more (${remaining} left)`,
      expandAll: 'Show all',
    },

    settings: {
      appearanceTitle: 'Appearance & Language',
      themeLabel: 'Theme',
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      languageLabel: 'Language',
      languageAuto: 'Browser',
      languageZh: '中文',
      languageEn: 'English',

      voiceModeTitle: 'Voice Engine',
      autoDesc: 'Local server first, then offline, then System Voice',
      autoBadgeLocalOnline: 'Local Online',
      autoBadgeOfflineReady: 'Offline Ready',
      autoBadgeSystem: 'System Voice',
      autoQuickDownloadMili: 'Download Offline Chinese voice (~7 MB)',
      downloadingOfflineZh: 'Downloading Offline Chinese voice…',

      offlineZhDesc: 'mili-tts · ~7 MB · For Mandarin articles',
      offlineBiDesc: 'Kokoro-82M · Best for English & mixed articles',
      readyWithSize: (size) => `Ready · ${size}`,
      downloadWithSize: (size) => `Download (${size})`,
      deleteCachedModelTitle: 'Delete cached model files',
      deleteMiliTitle: 'Delete cached mili-tts model',
      deleteKokoroTitle: 'Delete cached Kokoro model',

      localAccelDescMac: 'macOS · mlx-audio · Needs Apple Silicon',
      localAccelDescOther: 'Windows / Linux · Kokoro-FastAPI (CUDA/CPU)',
      connected: 'Connected',
      notStarted: 'Offline',
      checking: 'Checking…',

      cloudTtsDesc: 'Qwen / CosyVoice2 / Kokoro / Fish · Opt-in only',
      cloudBadgePending: 'Not set',
      cloudBadgeKeySet: 'Key set',
      cloudBadgeConfigured: 'Configured',
      cloudBadgeAgreement: 'Agreement needed',
      agree: 'Agree',
      cloudTtsAgreement: (destination) => `When you listen to a page, its text is sent to ${destination}.`,
      aiFilterAgreement: (destination) =>
        `When you use AI Filter, the title, address and text of the page are sent to ${destination}.`,

      sectionLocalPreset: 'Local Model Preset',
      sectionCloudConfig: 'Cloud TTS Setup',
      sectionVoice: 'Voice',

      providerLabel: 'Provider',
      endpointUrlOpenAiLabel: 'Endpoint URL (OpenAI /v1/audio/speech compatible)',
      apiKeyLocalLabel: 'API Key (stored locally in browser only)',
      modelLabel: 'Model',
      customModelOption: 'Custom model ID…',
      customModelPlaceholder: 'Enter custom model ID',
      customCloudModelPlaceholder: 'e.g. qwen-audio-4-tts / kokoro',
      voiceLabel: 'Voice',
      voiceIdLabel: 'Voice ID',
      voiceIdOptionalPlaceholder: 'Voice ID (optional)',
      customVoiceOption: 'Custom voice ID…',
      customVoiceDashscopePlaceholder: 'DashScope voice ID (e.g. longanlingxin_v4)',
      customVoiceStepfunPlaceholder: 'StepFun voice ID (e.g. nuanxinlizi)',
      customVoiceSiliconflowPlaceholder: 'SiliconFlow voice ID (e.g. anna or speech:my-voice)',
      customVoiceDeepinfraPlaceholder: 'DeepInfra voice ID (e.g. zf_xiaoxiao / Vivian)',
      customVoiceGenericPlaceholder: 'Enter provider voice ID',
      testAndPreview: 'Test & Preview',
      testingPreview: 'Synthesizing…',
      cloudPermissionDenied: 'Host permission for this cloud domain was denied. Allow access and try again.',

      presetFastTitle: 'Fast (Recommended)',
      presetFastSubMac: 'Kokoro-82M · M1 4× realtime',
      presetFastSubOther: 'Kokoro-FastAPI · :8880',
      presetExpressiveTitle: 'Expressive',
      presetExpressiveSubMac: 'Qwen3-TTS · Pro/Max',
      presetExpressiveSubOther: 'Qwen3-TTS · CUDA :8000',
      localVoiceLabel: 'Local Voice',
      quickStartMac: 'Quick start local mlx-audio on Apple Silicon:',
      quickStartOther: 'Quick start local Kokoro-FastAPI on Windows / Linux:',
      quickStartOtherCpuPrefix: 'Without an NVIDIA GPU, use ',
      quickStartOtherCpuMid: ' or run ',
      quickStartOtherCpuSuffix: ' from the repo.',

      localVoiceActiveLabel: (model) => `Local Voice (Active · ${model})`,
      offlineZhVoiceLabel: 'Offline Chinese Voice',
      offlineBiVoiceLabel: 'Offline Bilingual Voice',

      speedTitle: 'Reading Speed',

      aiDrawerTitle: 'AI Content Filter (Optional)',
      aiAutoTag: ' · Auto',
      aiDrawerDesc:
        'Removes inline ads, promos, and page noise, and optionally summarizes code blocks or tables for listening. Triggered on demand from the Article tab.',
      aiGroupLocal: 'Local & Free (On-device)',
      aiGroupCloud: 'Cloud APIs (Add API Key & pick a model)',
      aiGroupCustom: 'Advanced',
      endpointUrlLabel: 'Endpoint URL',
      backToModelList: 'Back to model list',
      enterModelIdPlaceholder: 'Enter model ID (e.g. qwen2.5:7b)',
      apiKeyLabel: 'API Key',
      autoRefineCheckbox: 'Automatically run AI Filter after extraction',
      rewriteComplexCheckbox: 'Generate spoken summaries for code blocks and tables',
      testAvailability: 'Test Availability',
      downloadGeminiNano: 'Download Gemini Nano',
      downloadingPct: (pct) => `Downloading ${pct}%`,
      geminiNanoNote:
        'Note: Chrome Built-in Gemini Nano currently works best for English, Japanese, and European languages. For complex Chinese pages, consider OpenCode Go, DeepSeek, or local Ollama.',
      geminiNanoManaged: 'Gemini Nano is managed globally by Chrome',
      manageOrDelete: 'Manage / Delete',
      llmPermissionDenied: 'Host permission for this domain was denied. Allow access and try again.',

      advancedDrawerTitle: 'Advanced & Cache',
      resetDefaults: 'Reset to Defaults',
      codePolicyLabel: 'Code Block Reading Policy',
      codePolicyPlaceholder: 'Speak short placeholder ("Code example omitted.")',
      codePolicySkip: 'Skip code blocks silently',
      codePolicyRead: 'Read code line by line',
      offlineCacheTitle: 'Offline Model Cache',
      deleteAllWithSize: (size) => `Delete All (${size})`,
      offlineZhCacheRow: (size) => `Offline Chinese (mili-tts): ${size}`,
      offlineBiCacheRow: (size, backend) =>
        `Offline Bilingual (Kokoro): ${size}${backend ? ` (${backend})` : ''}`,
      kokoroBackendLabel: 'Kokoro Runtime Backend',
      kokoroBackendAuto: 'Auto (WebGPU FP32 preferred)',
      kokoroBackendWebgpu: 'WebGPU (FP32, ~324 MB)',
      kokoroBackendWasm: 'WASM CPU (FP32, ~324 MB)',
      localServiceParamsTitle: 'Local Acceleration Server',
      preferLocalInAuto: 'Prefer local server in Smart Auto',
      apiKeyOptionalLocalLabel: 'API Key (optional for localhost)',
      testConnection: 'Test Connection',

      cacheDeletedNotice: (targetLabel, freedSize) =>
        `Deleted ${targetLabel}${freedSize ? ` (freed ${freedSize})` : ''}`,
      cacheTargetAll: 'all offline models',
      cacheTargetMili: 'Offline Chinese model (mili-tts)',
      cacheTargetKokoro: 'Offline Bilingual model (Kokoro)',
    },

    runtime: {
      idleStatusHint: (modeLabel) => `${modeLabel} · Idle`,
      autoStatusLine: (engine, backendSuffix, phase) =>
        `Smart Auto → ${engine}${backendSuffix} · ${phase}`,
      fixedStatusLine: (modeLabel, backendSuffix, phase) =>
        `${modeLabel}${backendSuffix} · ${phase}`,
      synthesisFallback: (reason) => `Synthesis failed: ${reason}. Using System Voice`,
      switchingAuto: 'Switched to Smart Auto; selecting the best voice engine…',
      switchingLocal: (modelTag) =>
        modelTag ? `Switching to Local Acceleration (${modelTag})…` : 'Switching to Local Acceleration…',
      switchingCloud: (model) =>
        model ? `Switching to Cloud TTS (${model})…` : 'Switching to Cloud TTS…',
      switchingEngine: (friendlyEngine) => `Switching to ${friendlyEngine}…`,
      switchedToEngine: (friendlyEngine) => `Switched to ${friendlyEngine}`,
      readyUsingEngine: (friendlyEngine) => `Ready · Using ${friendlyEngine}`,
      preparingProgress: (friendlyEngine, pct, usingSystemFallback) =>
        `Preparing ${friendlyEngine} (${pct}%)${usingSystemFallback ? ' · Using System Voice meanwhile' : ''}`,
      readyNextSentence: (friendlyEngine) =>
        `${friendlyEngine} is ready; switching on next sentence`,
      prepareFailed: (friendlyEngine, reason) => `${friendlyEngine} failed to prepare: ${reason}`,

      noReadableContent: 'No readable article content found on this page',
      extractionFailed: 'Failed to extract article content',
      chromeAiRefineFailed: 'Chrome Built-in AI Filter failed',
      aiConnecting: 'Connecting to Chrome Built-in AI…',
      aiRefiningBatch: (current, total, isChromeAi) =>
        isChromeAi
          ? `Filtering with Chrome Built-in AI (${current}/${total})…`
          : `Running AI Filter (${current}/${total})…`,
      aiRefineFailed: (msg) => `AI Filter did not complete: ${msg}`,
      aiRefineNoContent: 'Extract the page first before running AI Filter',
      aiRefineDoneSkipped: (count) => `skipped ${count} noise block${count === 1 ? '' : 's'}`,
      aiRefineDoneRewritten: (count) =>
        `summarized ${count} code/table block${count === 1 ? '' : 's'}`,
      aiRefineDoneSummary: (parts) => `AI Filter done: ${parts.join(', ')}`,
      aiRefineDoneClean: 'AI Filter done: article is already clean',
      aiRestored: 'Restored original extracted article',
      cloudConfiguredNotice: 'Cloud TTS configured. Click Start Reading to use it',
      noActiveTab: 'No active tab found',
      cannotOpenSidePanel: 'Could not determine the active tab to open the side panel',

      routerNoSystemVoice: 'System Voice engine is unavailable',
      routerPreparingBg: (label) =>
        `Preparing ${label}. Using System Voice for now`,
      routerSystemVoiceUnsupported: 'This browser does not support System Voice playback',
      routerLocalOffline: 'Local Acceleration is offline. Using System Voice',
      routerCloudIncomplete: 'Cloud TTS setup is incomplete. Using System Voice',
      routerCloudAgreement:
        'You have not agreed to send page text to Cloud TTS. Using System Voice. You can agree in Settings',
      unencryptedAddress:
        'Nothing is sent to another computer over http://, because others could read the page text and your API Key on the way. Use https:// or an address on this computer',
      agreementMissing: 'Agree in Settings to send page content to this provider first',
      routerEngineNotReady: (label) => `${label} is not ready yet. Using System Voice`,

      codePlaceholderSpeech: 'Code example omitted.',
    },
  },
};

export function getMessages(locale: UiLocale): UiMessages {
  return MESSAGES[locale];
}
