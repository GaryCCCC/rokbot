import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ADVISOR_CONFIG,
  type AdvisorResultView,
  type AgentSummary,
} from '@rokbot/protocol';
import { Composer } from '@/components/chat/Composer';
import { useChatStore } from '@/stores/chat-store';
import { useRosterStore } from '@/stores/roster-store';
import { useSessionStore } from '@/stores/session-store';
import { useUiStore } from '@/stores/ui-store';
import { api } from '@/transport';

function makeAgent(id = 'bot-a', name = 'BotA'): AgentSummary {
  return {
    id,
    name,
    title: 'Assistant',
    description: '',
    role: 'assistant',
    createdAtMs: 1000,
    updatedAtMs: 1000,
    isActive: false,
    isRunning: false,
    isComposingMessage: false,
    lastEntry: null,
    lastMessageId: null,
    lastMessagePreview: null,
    lastMessagePreviewSource: null,
    lastMessageAuthorId: null,
    newestEntryId: null,
    hasUnread: false,
    unreadCount: 0,
    lastViewedAt: 0,
    lastActivityAt: 1000,
    awaitingUserResponse: null,
    notificationsEnabled: false,
    notifyOnUpdatesEnabled: true,
    isHiddenFromSidebar: false,
    origin: 'user',
    isGroup: false,
    memberIds: [],
  };
}

function mockEnhancedSettings() {
  vi.spyOn(api, 'getSuggestionsSettings').mockResolvedValue({
    enabled: true,
    aiEnabled: true,
    completionEnabled: true,
    learningEnabled: true,
    localCompletionEnabled: true,
    quickPhrases: [],
    ...DEFAULT_ADVISOR_CONFIG,
    advisorEnhancedEnabled: true,
    updatedAt: null,
  });
  vi.spyOn(api, 'getSuggestions').mockResolvedValue({
    enabled: true,
    aiEnabled: true,
    quickPhrases: [],
    aiSuggestions: [],
    frequentSuggestions: [],
    completionCandidates: [],
    learningEnabled: true,
    localCompletionEnabled: true,
    suggestions: [],
    items: [],
    source: 'model',
    cached: false,
    lang: 'zh-CN',
    agentId: 'bot-a',
    requestId: 'req-1',
    historyId: 'hist-1',
  });
}

function makeBaseResult(patch: Partial<AdvisorResultView>): AdvisorResultView {
  return {
    template: 'rewrite',
    summary: '',
    strategies: [],
    draft: '',
    changes: [],
    terms: [],
    options: [],
    sections: [],
    suggestedFollowUp: '',
    noHistory: false,
    highRisk: false,
    ...patch,
  };
}

beforeEach(() => {
  localStorage.clear();
  useSessionStore.setState({
    initialized: true,
    authenticated: true,
    hostId: 'host-test',
    lang: 'zh-CN',
    appearance: 'light',
    hostSettings: { pinnedAgentIds: [], sidebarSections: [], notifications: { isEnabled: false } },
  });
  useUiStore.setState({
    searchOpen: false,
    settingsOpen: false,
    connectorsOpen: false,
    newBotOpen: false,
    newGroupOpen: false,
    voiceCallAgentId: null,
    pendingJumpEntryId: null,
    botColorInChatEnabled: true,
    toasts: [],
  });
  useChatStore.setState({
    entriesByAgent: {},
    nextBeforeSeqByAgent: {},
    loadingInitialByAgent: {},
    loadingOlderByAgent: {},
    optimisticByAgent: {},
    draftByAgent: {},
    multiSelectMode: false,
    selectedEntryIds: [],
  });
  mockEnhancedSettings();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PromptAdvisorPopup & Safety (M3)', () => {
  it('renders rewrite template with editable textarea, collapsible diff, truncation meta, no direct-send, and one-click undo', async () => {
    const agent = makeAgent('bot-a', 'BotA');
    useRosterStore.setState({ agents: [agent], selectedAgentId: agent.id });
    useChatStore.getState().setDraftText(agent.id, '帮我看看这个接口');

    vi.spyOn(api, 'advisePrompt').mockResolvedValue(
      makeBaseResult({
        template: 'rewrite',
        summary: '补全了目标、边界和真证据要求',
        draft: '请检查 /api/v1/orders 接口的 500 报错，范围仅限订单查询，交付前贴出真实 curl 输出。',
        changes: ['明确排查目标与路径', '补充范围边界与真实输出证据'],
        contextMessageCount: 10,
        contextTruncated: true,
      }),
    );

    render(<Composer agent={agent} />);
    await waitFor(() => expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('advisor-btn-advisor-polish'));
    await waitFor(() => expect(screen.getByTestId('advisor-template-rewrite')).toBeInTheDocument());

    // Truncation metadata badge
    expect(screen.getByTestId('advisor-context-meta').textContent).toContain('基于最近 10 条对话');
    // No direct-send action inside popup
    expect(screen.getByTestId('advisor-popup').textContent).not.toContain('直接发送');

    // Collapsible original & changes
    expect(screen.queryByTestId('advisor-rewrite-diff-body')).toBeNull();
    fireEvent.click(screen.getByTestId('advisor-rewrite-diff-toggle'));
    const diffBody = screen.getByTestId('advisor-rewrite-diff-body');
    expect(diffBody.textContent).toContain('帮我看看这个接口');
    expect(diffBody.textContent).toContain('明确排查目标与路径');

    // Edit rewritten text before replacing
    const textarea = screen.getByTestId('advisor-rewrite-textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: `${textarea.value} 谢谢` } });

    // Replace draft -> closes popup, updates draft, and shows one-click undo
    fireEvent.click(screen.getByTestId('advisor-replace-draft-btn'));
    expect(screen.queryByTestId('advisor-popup')).toBeNull();
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toContain('谢谢');

    // One-click undo restores exact original draft
    expect(screen.getByTestId('advisor-undo-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('advisor-undo-btn'));
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('帮我看看这个接口');
    expect(screen.queryByTestId('advisor-undo-banner')).toBeNull();
  });

  it('handles options template append vs fill when draft is empty vs non-empty', async () => {
    const agent = makeAgent('bot-a', 'BotA');
    useRosterStore.setState({ agents: [agent], selectedAgentId: agent.id });

    vi.spyOn(api, 'advisePrompt').mockResolvedValue(
      makeBaseResult({
        template: 'options',
        summary: '当前卡在需求范围还没收口',
        terms: [{ term: '边界', explanation: '明确这次不做什么' }],
        options: [
          {
            id: 'opt-a',
            label: '先对齐边界',
            prompt: '请先复述这次目标与边界，再动手。',
            rationale: '避免返工',
          },
        ],
      }),
    );

    render(<Composer agent={agent} />);
    await waitFor(() => expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument());

    // 1. Empty draft -> shows 填入草稿 (not 追加填入)
    fireEvent.click(screen.getByTestId('advisor-btn-advisor-stuck'));
    await waitFor(() => expect(screen.getByTestId('advisor-template-options')).toBeInTheDocument());
    expect(screen.getByTestId('advisor-term-chip').textContent).toContain('边界');
    expect(screen.getByTestId('advisor-option-fill-opt-a')).toBeInTheDocument();
    expect(screen.queryByTestId('advisor-option-append-opt-a')).toBeNull();

    fireEvent.click(screen.getByTestId('advisor-option-fill-opt-a'));
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('请先复述这次目标与边界，再动手。');

    // 2. Non-empty draft -> shows 追加填入 and 替换草稿
    fireEvent.click(screen.getByTestId('advisor-btn-advisor-stuck'));
    await waitFor(() => expect(screen.getByTestId('advisor-option-append-opt-a')).toBeInTheDocument());
    expect(screen.getByTestId('advisor-option-replace-opt-a')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('advisor-option-append-opt-a'));
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe(
      '请先复述这次目标与边界，再动手。\n请先复述这次目标与边界，再动手。',
    );
  });

  it('renders explain template and shows 填入草稿 only when suggestedFollowUp is present', async () => {
    const agent = makeAgent('bot-a', 'BotA');
    useRosterStore.setState({ agents: [agent], selectedAgentId: agent.id });

    const adviseSpy = vi.spyOn(api, 'advisePrompt').mockResolvedValueOnce(
      makeBaseResult({
        template: 'explain',
        summary: '大白话：接口超时是因为锁冲突。',
        sections: [{ title: '结论', items: ['先释放旧连接再重试'] }],
        suggestedFollowUp: '',
      }),
    );

    render(<Composer agent={agent} />);
    await waitFor(() => expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument());

    // Without suggestedFollowUp -> no 填入草稿 button
    fireEvent.click(screen.getByTestId('advisor-btn-advisor-plain'));
    await waitFor(() => expect(screen.getByTestId('advisor-template-explain')).toBeInTheDocument());
    expect(screen.queryByTestId('advisor-followup-fill-btn')).toBeNull();
    expect(screen.getByTestId('advisor-popup').textContent).not.toContain('直接发送');
    fireEvent.click(screen.getByTestId('advisor-explain-close-btn'));

    // With suggestedFollowUp -> 填入草稿 appears and fills draft
    adviseSpy.mockResolvedValueOnce(
      makeBaseResult({
        template: 'explain',
        summary: '进展梳理完成',
        sections: [{ title: '等我拍板的决定', items: ['是否保留旧接口'] }],
        suggestedFollowUp: '请告诉我保留旧接口会多花多少成本？',
      }),
    );
    fireEvent.click(screen.getByTestId('advisor-btn-advisor-plain'));
    await waitFor(() => expect(screen.getByTestId('advisor-followup-fill-btn')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('advisor-followup-fill-btn'));
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('请告诉我保留旧接口会多花多少成本？');
  });

  it('guards against draftHash conflict instead of silently overwriting, offering overwrite/copy/cancel', async () => {
    const agent = makeAgent('bot-a', 'BotA');
    useRosterStore.setState({ agents: [agent], selectedAgentId: agent.id });
    useChatStore.getState().setDraftText(agent.id, '原始草稿');

    let resolveReq!: (val: AdvisorResultView) => void;
    vi.spyOn(api, 'advisePrompt').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReq = resolve;
        }),
    );

    render(<Composer agent={agent} />);
    await waitFor(() => expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('advisor-btn-advisor-polish'));
    await waitFor(() => expect(screen.getByTestId('advisor-loading')).toBeInTheDocument());

    // User edits draft while request is in flight!
    act(() => {
      useChatStore.getState().setDraftText(agent.id, '用户刚补充的新内容');
    });

    await act(async () => {
      resolveReq(
        makeBaseResult({
          template: 'rewrite',
          summary: '打磨完成',
          draft: 'AI 改写后的草稿',
        }),
      );
    });
    await waitFor(() => expect(screen.getByTestId('advisor-replace-draft-btn')).toBeInTheDocument());

    // Clicking 替换草稿 MUST NOT overwrite silently — must show conflict prompt
    fireEvent.click(screen.getByTestId('advisor-replace-draft-btn'));
    expect(screen.getByTestId('advisor-draft-conflict')).toBeInTheDocument();
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('用户刚补充的新内容');

    // Cancel keeps user's edited draft
    fireEvent.click(screen.getByTestId('advisor-conflict-cancel'));
    expect(screen.queryByTestId('advisor-draft-conflict')).toBeNull();
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('用户刚补充的新内容');

    // Trigger again and confirm Overwrite -> replaces draft AND allows undo back to edited draft
    fireEvent.click(screen.getByTestId('advisor-replace-draft-btn'));
    fireEvent.click(screen.getByTestId('advisor-conflict-overwrite'));
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('AI 改写后的草稿');
    fireEvent.click(screen.getByTestId('advisor-undo-btn'));
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('用户刚补充的新内容');
  });

  it('refuses to fill draft when user switches to a different agent', async () => {
    const botA = makeAgent('bot-a', 'BotA');
    const botB = makeAgent('bot-b', 'BotB');
    useRosterStore.setState({ agents: [botA, botB], selectedAgentId: botA.id });
    useChatStore.getState().setDraftText(botA.id, 'Bot A 的草稿');
    useChatStore.getState().setDraftText(botB.id, 'Bot B 原草稿');

    vi.spyOn(api, 'advisePrompt').mockResolvedValue(
      makeBaseResult({
        template: 'rewrite',
        summary: '打磨完成',
        draft: '应该属于 Bot A 的改写',
      }),
    );

    const { rerender } = render(<Composer agent={botA} />);
    await waitFor(() => expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('advisor-btn-advisor-polish'));
    await waitFor(() => expect(screen.getByTestId('advisor-replace-draft-btn')).toBeInTheDocument());

    // Switch active agent to Bot B
    rerender(<Composer agent={botB} />);

    expect(screen.getByTestId('advisor-agent-mismatch')).toBeInTheDocument();
    expect(screen.getByTestId('advisor-replace-draft-btn')).toBeDisabled();
    fireEvent.click(screen.getByTestId('advisor-replace-draft-btn'));
    // Bot B's draft is untouched
    expect(useChatStore.getState().draftByAgent[botB.id]?.text).toBe('Bot B 原草稿');
  });

  it('supports AbortController Stop while generating, Esc close, and light error + Retry without losing draft', async () => {
    const agent = makeAgent('bot-a', 'BotA');
    useRosterStore.setState({ agents: [agent], selectedAgentId: agent.id });
    useChatStore.getState().setDraftText(agent.id, '绝不能丢失的草稿');

    let capturedSignal: AbortSignal | undefined;
    const adviseSpy = vi.spyOn(api, 'advisePrompt').mockImplementation((_body, signal) => {
      capturedSignal = signal;
      return new Promise(() => undefined);
    });

    render(<Composer agent={agent} />);
    await waitFor(() => expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument());

    // Stop via AbortController
    fireEvent.click(screen.getByTestId('advisor-btn-advisor-polish'));
    await waitFor(() => expect(screen.getByTestId('advisor-stop-btn')).toBeInTheDocument());
    expect(capturedSignal?.aborted).toBe(false);
    fireEvent.click(screen.getByTestId('advisor-stop-btn'));
    expect(capturedSignal?.aborted).toBe(true);
    expect(screen.queryByTestId('advisor-popup')).toBeNull();
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('绝不能丢失的草稿');

    // Error + Retry + Esc close
    adviseSpy.mockRejectedValueOnce(new Error('参谋生成超时（25s），请重试'));
    fireEvent.click(screen.getByTestId('advisor-btn-advisor-polish'));
    await waitFor(() => expect(screen.getByTestId('advisor-error')).toBeInTheDocument());
    expect(screen.getByTestId('advisor-error').textContent).toContain('超时');
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('绝不能丢失的草稿');

    adviseSpy.mockResolvedValueOnce(
      makeBaseResult({ template: 'rewrite', summary: '重试成功', draft: '重试后的草稿' }),
    );
    fireEvent.click(screen.getByTestId('advisor-retry-btn'));
    await waitFor(() => expect(screen.getByTestId('advisor-template-rewrite')).toBeInTheDocument());

    // Esc closes popup
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('advisor-popup')).toBeNull();
    expect(useChatStore.getState().draftByAgent[agent.id]?.text).toBe('绝不能丢失的草稿');
  });
});
