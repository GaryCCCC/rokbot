import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ADVISOR_BUTTONS,
  DEFAULT_ADVISOR_CONFIG,
  DEFAULT_ADVISOR_STRATEGIES,
  type AgentSummary,
} from '@rokbot/protocol';
import { Composer } from '@/components/chat/Composer';
import {
  PromptAdvisorToolbar,
  applyShortcutTextToDraft,
} from '@/components/chat/PromptAdvisorToolbar';
import { useChatStore } from '@/stores/chat-store';
import { useRosterStore } from '@/stores/roster-store';
import { useSessionStore } from '@/stores/session-store';
import { useUiStore } from '@/stores/ui-store';
import { api } from '@/transport';

function makeAgent(id = 'bot-advisor', name = 'AdvisorBot'): AgentSummary {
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
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PromptAdvisorToolbar (M2)', () => {
  it('renders Chinese single-line bar buttons, menus, and never exposes internal skill names', () => {
    const onRunAdvisor = vi.fn();
    const onTriggerShortcut = vi.fn();
    render(
      <PromptAdvisorToolbar
        buttons={DEFAULT_ADVISOR_BUTTONS}
        strategies={DEFAULT_ADVISOR_STRATEGIES}
        draftText=""
        loading={false}
        onRunAdvisor={onRunAdvisor}
        onTriggerShortcut={onTriggerShortcut}
      />,
    );

    const toolbar = screen.getByTestId('advisor-toolbar');
    expect(toolbar.textContent).toContain('打磨草稿');
    expect(toolbar.textContent).toContain('卡壳诊断');
    expect(toolbar.textContent).toContain('说人话');
    expect(toolbar.textContent).toContain('更多参谋');
    expect(toolbar.textContent).toContain('Grill Me');
    expect(toolbar.textContent).toContain('先对齐');
    expect(toolbar.textContent).toContain('要真证据');
    expect(toolbar.textContent).toContain('快捷指令');
    expect(toolbar.textContent?.toLowerCase()).not.toContain('interrogate');
    expect(toolbar.textContent?.toLowerCase()).not.toContain('blast-radius');

    // Empty draft disables only 打磨草稿, NOT 卡壳诊断 or 说人话
    expect(screen.getByTestId('advisor-btn-advisor-polish')).toBeDisabled();
    expect(screen.getByTestId('advisor-btn-advisor-stuck')).not.toBeDisabled();
    expect(screen.getByTestId('advisor-btn-advisor-plain')).not.toBeDisabled();

    // More advisors menu
    fireEvent.click(screen.getByTestId('advisor-more-menu-btn'));
    const moreMenu = screen.getByTestId('advisor-more-menu');
    expect(moreMenu.textContent).toContain('捋进度');
    expect(moreMenu.textContent).toContain('挑刺把关');
    expect(screen.getByTestId('advisor-btn-advisor-progress')).not.toBeDisabled();
    expect(screen.getByTestId('advisor-btn-advisor-challenge')).not.toBeDisabled();

    // Shortcut menu groups
    fireEvent.click(screen.getByTestId('shortcut-menu-btn'));
    const shortcutMenu = screen.getByTestId('shortcut-menu');
    expect(shortcutMenu.textContent).toContain('理解与对齐');
    expect(shortcutMenu.textContent).toContain('先看极简方案');
    expect(shortcutMenu.textContent).toContain('纠偏与理解');
    expect(shortcutMenu.textContent).toContain('停下查前提');
    expect(shortcutMenu.textContent).toContain('教明白我');
    expect(shortcutMenu.textContent).toContain('验收与沉淀');
    expect(shortcutMenu.textContent).toContain('去 AI 味');
    expect(shortcutMenu.textContent).toContain('复盘沉淀');
  });

  it('supports data-driven placement (hidden/bar/menu) and order', () => {
    const customButtons = DEFAULT_ADVISOR_BUTTONS.map((b) =>
      b.id === 'shortcut-grill-me'
        ? { ...b, placement: 'hidden' as const }
        : b.id === 'advisor-plain'
          ? { ...b, order: 0 }
          : b.id === 'advisor-polish'
            ? { ...b, order: 2 }
            : b,
    );
    render(
      <PromptAdvisorToolbar
        buttons={customButtons}
        strategies={DEFAULT_ADVISOR_STRATEGIES}
        draftText="已有草稿"
        loading={false}
        onRunAdvisor={vi.fn()}
        onTriggerShortcut={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('shortcut-btn-shortcut-grill-me')).toBeNull();
    expect(screen.getByTestId('advisor-btn-advisor-polish')).not.toBeDisabled();
  });

  it('renders narrow compact pills and closes menus with Esc and outside click', () => {
    render(
      <div>
        <button type="button" data-testid="outside-area">
          Outside
        </button>
        <PromptAdvisorToolbar
          buttons={DEFAULT_ADVISOR_BUTTONS}
          strategies={DEFAULT_ADVISOR_STRATEGIES}
          draftText=""
          loading={false}
          compact={true}
          onRunAdvisor={vi.fn()}
          onTriggerShortcut={vi.fn()}
        />
      </div>,
    );

    const compactBar = screen.getByTestId('advisor-toolbar-compact');
    expect(compactBar.className).toContain('flex');
    expect(screen.getByTestId('advisor-toolbar-wide').className).toContain('hidden');

    // Open compact advisor menu and close via Esc
    fireEvent.click(screen.getByTestId('advisor-compact-trigger'));
    expect(screen.getByTestId('advisor-compact-menu')).toBeInTheDocument();
    expect(screen.getByTestId('advisor-compact-btn-advisor-polish')).toBeDisabled();
    expect(screen.getByTestId('advisor-compact-btn-advisor-stuck')).not.toBeDisabled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('advisor-compact-menu')).toBeNull();

    // Open compact shortcut menu and close via outside mousedown
    fireEvent.click(screen.getByTestId('shortcut-compact-trigger'));
    const shortcutMenu = screen.getByTestId('shortcut-compact-menu');
    expect(shortcutMenu).toBeInTheDocument();
    expect(shortcutMenu.textContent).toContain('复盘沉淀');

    fireEvent.mouseDown(screen.getByTestId('outside-area'));
    expect(screen.queryByTestId('shortcut-compact-menu')).toBeNull();
  });

  it('dynamically collapses to compact pills on wide-bar overflow and expands back when space permits', async () => {
    const activeCallbacks = new Set<ResizeObserverCallback>();
    const OriginalRO = globalThis.ResizeObserver;
    class MockResizeObserver {
      cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
        activeCallbacks.add(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        activeCallbacks.delete(this.cb);
      }
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

    try {
      const longButtons = DEFAULT_ADVISOR_BUTTONS.map((b, i) =>
        i === 0 ? { ...b, label: '超长自定义参谋按钮名称用于触发动态溢出检测' } : b,
      );
      render(
        <PromptAdvisorToolbar
          buttons={longButtons}
          strategies={DEFAULT_ADVISOR_STRATEGIES}
          draftText="草稿"
          loading={false}
          onRunAdvisor={vi.fn()}
          onTriggerShortcut={vi.fn()}
        />,
      );

      const root = screen.getByTestId('advisor-toolbar');
      const wide = screen.getByTestId('advisor-toolbar-wide');
      const compact = screen.getByTestId('advisor-toolbar-compact');

      // Simulate overflow: wide bar needs 920px inside a 720px container
      let rootWidth = 720;
      let wideClientWidth = 700;
      let wideScrollWidth = 920;
      Object.defineProperty(root, 'clientWidth', { configurable: true, get: () => rootWidth });
      Object.defineProperty(wide, 'clientWidth', { configurable: true, get: () => wideClientWidth });
      Object.defineProperty(wide, 'scrollWidth', { configurable: true, get: () => wideScrollWidth });

      // Trigger ResizeObserver -> collapses to compact pills
      act(() => {
        activeCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
      });
      await waitFor(() => {
        expect(compact.className).toContain('flex');
        expect(compact.className).not.toContain('sm:hidden');
        expect(wide.className).toContain('hidden');
      });

      // Now container widens to 960px (>= threshold 936px) -> expands back to wide single-line bar
      rootWidth = 960;
      wideClientWidth = 940;
      wideScrollWidth = 920;
      act(() => {
        activeCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
      });
      await waitFor(() => {
        expect(wide.className).toContain('sm:flex');
        expect(compact.className).toContain('sm:hidden');
      });
    } finally {
      globalThis.ResizeObserver = OriginalRO;
    }
  });

  it('fills empty draft and newline-appends on subsequent shortcut clicks without auto-sending', () => {
    expect(applyShortcutTextToDraft('', '第一句')).toBe('第一句');
    expect(applyShortcutTextToDraft('   ', '第一句')).toBe('第一句');
    expect(applyShortcutTextToDraft('原草稿', '第二句')).toBe('原草稿\n第二句');
  });

  it('integrates with Composer: inserts and combines shortcuts in draft without sending, while keeping basic mode unchanged when OFF', async () => {
    const agent = makeAgent();
    useRosterStore.setState({ agents: [agent], selectedAgentId: agent.id });
    const sendSpy = vi.spyOn(useChatStore.getState(), 'sendMessage').mockResolvedValue();
    vi.spyOn(api, 'getSuggestions').mockResolvedValue({
      enabled: true,
      aiEnabled: true,
      quickPhrases: [],
      aiSuggestions: ['基础建议一', '基础建议二'],
      frequentSuggestions: [],
      completionCandidates: [],
      learningEnabled: true,
      localCompletionEnabled: true,
      suggestions: ['基础建议一', '基础建议二'],
      items: [
        { type: 'ai', text: '基础建议一' },
        { type: 'ai', text: '基础建议二' },
      ],
      source: 'model',
      cached: false,
      lang: 'zh-CN',
      agentId: agent.id,
      requestId: 'req-1',
      historyId: 'hist-1',
    });

    // Enhanced mode ON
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

    const { unmount } = render(<Composer agent={agent} />);
    await waitFor(() => {
      expect(screen.getByTestId('advisor-toolbar')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('shortcut-btn-shortcut-grill-me'));
    fireEvent.click(screen.getByTestId('shortcut-btn-shortcut-real-evidence'));

    const draftText = useChatStore.getState().draftByAgent[agent.id]?.text ?? '';
    expect(draftText).toContain('Grill-Me 模式');
    expect(draftText).toContain('\n交付前请对真实产物跑验证');
    expect(sendSpy).not.toHaveBeenCalled();

    unmount();

    // Basic mode OFF
    vi.spyOn(api, 'getSuggestionsSettings').mockResolvedValue({
      enabled: true,
      aiEnabled: true,
      completionEnabled: true,
      learningEnabled: true,
      localCompletionEnabled: true,
      quickPhrases: [],
      ...DEFAULT_ADVISOR_CONFIG,
      advisorEnhancedEnabled: false,
      updatedAt: null,
    });

    render(<Composer agent={agent} />);
    const textarea = screen.getByRole('textbox');
    fireEvent.focus(textarea);
    await waitFor(() => {
      expect(screen.queryByTestId('advisor-toolbar')).toBeNull();
    });
  });
});
