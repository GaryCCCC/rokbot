import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import {
  DEFAULT_ADVISOR_BUTTONS,
  DEFAULT_ADVISOR_STRATEGIES,
  advisorRequiresDraft,
  type AdvisorButton,
  type AdvisorStrategy,
} from '@rokbot/protocol';

export interface PromptAdvisorToolbarProps {
  buttons: AdvisorButton[];
  strategies: AdvisorStrategy[];
  draftText: string;
  loading: boolean;
  compact?: boolean;
  activeStrategyId?: string | null;
  onRunAdvisor: (button: AdvisorButton, strategy: AdvisorStrategy) => void;
  onTriggerShortcut: (button: AdvisorButton) => void;
}

export function applyShortcutTextToDraft(currentDraft: string, shortcutText: string): string {
  const text = shortcutText.trim();
  if (!text) return currentDraft;
  return currentDraft.trim().length > 0 ? `${currentDraft}\n${text}` : text;
}

const TOOLBAR_COMPACT_BREAKPOINT_PX = 660;

type OpenMenu = 'none' | 'more-advisor' | 'shortcut' | 'compact-advisor' | 'compact-shortcut';

export const PromptAdvisorToolbar: React.FC<PromptAdvisorToolbarProps> = ({
  buttons,
  strategies,
  draftText,
  loading,
  compact = false,
  activeStrategyId,
  onRunAdvisor,
  onTriggerShortcut,
}) => {
  const [openMenu, setOpenMenu] = useState<OpenMenu>('none');
  const [measuredNarrow, setMeasuredNarrow] = useState<boolean | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = (width: number) => {
      if (width > 0) {
        const next = width < TOOLBAR_COMPACT_BREAKPOINT_PX;
        setMeasuredNarrow((prev) => (prev === next ? prev : next));
      }
    };
    updateWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth;
      updateWidth(width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpenMenu('none');
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [openMenu]);

  const effectiveStrategies = strategies.length > 0 ? strategies : DEFAULT_ADVISOR_STRATEGIES;
  const effectiveButtons = buttons.length > 0 ? buttons : DEFAULT_ADVISOR_BUTTONS;

  const strategyById = useMemo(
    () => new Map(effectiveStrategies.map((s) => [s.id, s])),
    [effectiveStrategies],
  );

  const visibleButtons = useMemo(
    () =>
      effectiveButtons
        .filter((b) => b.enabled !== false && b.placement !== 'hidden')
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [effectiveButtons],
  );

  const advisorBarButtons = useMemo(
    () => visibleButtons.filter((b) => b.kind === 'advisor' && b.placement === 'bar'),
    [visibleButtons],
  );
  const advisorMenuButtons = useMemo(
    () => visibleButtons.filter((b) => b.kind === 'advisor' && b.placement === 'menu'),
    [visibleButtons],
  );
  const allAdvisorButtons = useMemo(
    () => visibleButtons.filter((b) => b.kind === 'advisor'),
    [visibleButtons],
  );

  const shortcutBarButtons = useMemo(
    () => visibleButtons.filter((b) => b.kind === 'shortcut' && b.placement === 'bar'),
    [visibleButtons],
  );
  const shortcutMenuButtons = useMemo(
    () => visibleButtons.filter((b) => b.kind === 'shortcut' && b.placement === 'menu'),
    [visibleButtons],
  );
  const allShortcutButtons = useMemo(
    () => visibleButtons.filter((b) => b.kind === 'shortcut'),
    [visibleButtons],
  );

  const groupShortcuts = (list: AdvisorButton[]) => {
    const groups = new Map<string, AdvisorButton[]>();
    for (const btn of list) {
      const groupName = btn.group?.trim() || '快捷指令';
      const arr = groups.get(groupName) ?? [];
      arr.push(btn);
      groups.set(groupName, arr);
    }
    return Array.from(groups.entries());
  };

  const shortcutMenuGroups = useMemo(() => groupShortcuts(shortcutMenuButtons), [shortcutMenuButtons]);
  const allShortcutGroups = useMemo(() => groupShortcuts(allShortcutButtons), [allShortcutButtons]);

  const resolveStrategy = (btn: AdvisorButton): AdvisorStrategy => {
    const found = (btn.refId ? strategyById.get(btn.refId) : undefined) ?? strategyById.get(btn.id);
    if (found) return found;
    return {
      id: btn.refId || btn.id,
      name: btn.label,
      prompt: btn.prompt || btn.label,
      inputPolicy: 'context-optional-draft',
      resultView: 'rewrite',
      version: 1,
      builtin: false,
    };
  };

  const isDraftEmpty = draftText.trim().length === 0;

  const isAdvisorDisabled = (btn: AdvisorButton) => {
    if (loading) return true;
    const strat = resolveStrategy(btn);
    return advisorRequiresDraft(strat) && isDraftEmpty;
  };

  const handleAdvisorClick = (btn: AdvisorButton) => {
    if (isAdvisorDisabled(btn)) return;
    setOpenMenu('none');
    onRunAdvisor(btn, resolveStrategy(btn));
  };

  const handleShortcutClick = (btn: AdvisorButton) => {
    setOpenMenu('none');
    onTriggerShortcut(btn);
  };

  const pillClass =
    'h-[26px] px-2 rounded-full border border-[var(--rok-border-subtle)] text-[12px] font-medium whitespace-nowrap inline-flex items-center gap-1 shrink-0 transition cursor-pointer bg-[var(--rok-bg-card)] text-[var(--rok-text-primary)] hover:bg-[var(--rok-bg-surface-2)] disabled:opacity-45 disabled:cursor-not-allowed';

  const shortcutPillClass =
    'h-[26px] px-2 rounded-full border border-[#D6E8FF] dark:border-[#1D6CE0]/30 text-[12px] font-medium whitespace-nowrap inline-flex items-center gap-1 shrink-0 transition cursor-pointer bg-[#EBF4FF] dark:bg-[#1D6CE0]/18 text-[#1D6CE0] dark:text-[#7AB8FF] hover:bg-[#DCEBFF] dark:hover:bg-[#1D6CE0]/26';

  const menuContainerClass =
    'absolute bottom-full mb-1.5 z-40 min-w-[210px] max-w-[300px] max-h-[min(60vh,420px)] overflow-y-auto rounded-[14px] border border-[var(--rok-border-subtle)] bg-[var(--rok-bg-card)] shadow-[0_12px_32px_rgba(0,0,0,0.16)] p-1.5';

  const forceCompact = compact || measuredNarrow === true;
  const forceWide = !compact && measuredNarrow === false;
  const desktopVisibilityClass = forceCompact ? 'hidden' : forceWide ? 'flex' : 'hidden sm:flex';
  const compactVisibilityClass = forceCompact ? 'flex' : forceWide ? 'hidden' : 'flex sm:hidden';

  return (
    <div
      ref={rootRef}
      data-testid="advisor-toolbar"
      className="rok-composer-overlay pointer-events-auto relative flex items-center gap-1.5 min-h-[28px] bg-gradient-to-t from-[var(--rok-bg-paper)] from-65% via-[var(--rok-bg-paper)]/95 to-transparent pt-2.5 pb-2 -mb-2 -mx-2 px-2"
    >
      {/* Desktop / wide single-line toolbar (no wrapping) */}
      <div
        data-testid="advisor-toolbar-wide"
        className={`${desktopVisibilityClass} items-center gap-1 flex-nowrap min-w-0 w-full`}
      >
        {/* Advisor bar buttons */}
        <div className="flex items-center gap-1 flex-nowrap shrink-0">
          {advisorBarButtons.map((btn) => {
            const disabled = isAdvisorDisabled(btn);
            const strat = resolveStrategy(btn);
            const isActiveLoading = loading && activeStrategyId === strat.id;
            return (
              <button
                key={btn.id}
                type="button"
                data-testid={`advisor-btn-${btn.id}`}
                data-strategy-id={strat.id}
                disabled={disabled}
                title={disabled && isDraftEmpty ? '请先输入草稿' : strat.prompt}
                onClick={() => handleAdvisorClick(btn)}
                className={pillClass}
              >
                {isActiveLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : btn.icon ? (
                  <span aria-hidden="true">{btn.icon}</span>
                ) : null}
                <span>{btn.label}</span>
              </button>
            );
          })}

          {advisorMenuButtons.length > 0 && (
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="advisor-more-menu-btn"
                aria-expanded={openMenu === 'more-advisor'}
                onClick={() => setOpenMenu((cur) => (cur === 'more-advisor' ? 'none' : 'more-advisor'))}
                className={pillClass}
              >
                <span>更多参谋</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              {openMenu === 'more-advisor' && (
                <div data-testid="advisor-more-menu" className={`${menuContainerClass} left-0`}>
                  {advisorMenuButtons.map((btn) => {
                    const disabled = isAdvisorDisabled(btn);
                    const strat = resolveStrategy(btn);
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        data-testid={`advisor-btn-${btn.id}`}
                        data-strategy-id={strat.id}
                        disabled={disabled}
                        title={disabled && isDraftEmpty ? '请先输入草稿' : strat.prompt}
                        onClick={() => handleAdvisorClick(btn)}
                        className="w-full text-left px-2.5 py-1.5 rounded-[10px] text-[12.5px] flex items-center gap-2 hover:bg-[var(--rok-bg-surface-2)] text-[var(--rok-text-primary)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {btn.icon && <span aria-hidden="true">{btn.icon}</span>}
                        <span className="truncate font-medium">{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Visual divider */}
        {allAdvisorButtons.length > 0 && allShortcutButtons.length > 0 && (
          <div
            aria-hidden="true"
            className="h-4 w-px bg-[var(--rok-border)] shrink-0 mx-0.5"
          />
        )}

        {/* Shortcut bar buttons */}
        <div className="flex items-center gap-1 flex-nowrap min-w-0">
          {shortcutBarButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              data-testid={`shortcut-btn-${btn.id}`}
              title={btn.text || btn.label}
              onClick={() => handleShortcutClick(btn)}
              className={shortcutPillClass}
            >
              {btn.icon && <span aria-hidden="true">{btn.icon}</span>}
              <span>{btn.label}</span>
            </button>
          ))}

          {shortcutMenuButtons.length > 0 && (
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="shortcut-menu-btn"
                aria-expanded={openMenu === 'shortcut'}
                onClick={() => setOpenMenu((cur) => (cur === 'shortcut' ? 'none' : 'shortcut'))}
                className={shortcutPillClass}
              >
                <span>快捷指令</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              {openMenu === 'shortcut' && (
                <div data-testid="shortcut-menu" className={`${menuContainerClass} right-0`}>
                  {shortcutMenuGroups.map(([groupName, items]) => (
                    <div key={groupName} className="mb-1.5 last:mb-0">
                      <div className="px-2 py-1 text-[11px] font-semibold text-[var(--rok-text-muted)]">
                        {groupName}
                      </div>
                      {items.map((btn) => (
                        <button
                          key={btn.id}
                          type="button"
                          data-testid={`shortcut-btn-${btn.id}`}
                          title={btn.text || btn.label}
                          onClick={() => handleShortcutClick(btn)}
                          className="w-full text-left px-2.5 py-1.5 rounded-[10px] text-[12.5px] flex items-center gap-2 hover:bg-[var(--rok-bg-surface-2)] text-[var(--rok-text-primary)] cursor-pointer"
                        >
                          {btn.icon && <span aria-hidden="true">{btn.icon}</span>}
                          <span className="truncate font-medium">{btn.label}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Narrow-screen collapsed pills (single line, no wrapping) */}
      <div
        data-testid="advisor-toolbar-compact"
        className={`${compactVisibilityClass} items-center gap-1.5 flex-nowrap w-full`}
      >
        {allAdvisorButtons.length > 0 && (
          <div className="relative shrink-0">
            <button
              type="button"
              data-testid="advisor-compact-trigger"
              aria-expanded={openMenu === 'compact-advisor'}
              onClick={() =>
                setOpenMenu((cur) => (cur === 'compact-advisor' ? 'none' : 'compact-advisor'))
              }
              className={pillClass}
            >
              <span aria-hidden="true">✨</span>
              <span>参谋</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>
            {openMenu === 'compact-advisor' && (
              <div data-testid="advisor-compact-menu" className={`${menuContainerClass} left-0`}>
                {allAdvisorButtons.map((btn) => {
                  const disabled = isAdvisorDisabled(btn);
                  const strat = resolveStrategy(btn);
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      data-testid={`advisor-compact-btn-${btn.id}`}
                      data-strategy-id={strat.id}
                      disabled={disabled}
                      title={disabled && isDraftEmpty ? '请先输入草稿' : strat.prompt}
                      onClick={() => handleAdvisorClick(btn)}
                      className="w-full text-left px-2.5 py-1.5 rounded-[10px] text-[12.5px] flex items-center gap-2 hover:bg-[var(--rok-bg-surface-2)] text-[var(--rok-text-primary)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {btn.icon && <span aria-hidden="true">{btn.icon}</span>}
                      <span className="truncate font-medium">{btn.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {allShortcutButtons.length > 0 && (
          <div className="relative shrink-0">
            <button
              type="button"
              data-testid="shortcut-compact-trigger"
              aria-expanded={openMenu === 'compact-shortcut'}
              onClick={() =>
                setOpenMenu((cur) => (cur === 'compact-shortcut' ? 'none' : 'compact-shortcut'))
              }
              className={shortcutPillClass}
            >
              <span aria-hidden="true">⚡</span>
              <span>快捷指令</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>
            {openMenu === 'compact-shortcut' && (
              <div data-testid="shortcut-compact-menu" className={`${menuContainerClass} left-0`}>
                {allShortcutGroups.map(([groupName, items]) => (
                  <div key={groupName} className="mb-1.5 last:mb-0">
                    <div className="px-2 py-1 text-[11px] font-semibold text-[var(--rok-text-muted)]">
                      {groupName}
                    </div>
                    {items.map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        data-testid={`shortcut-compact-btn-${btn.id}`}
                        title={btn.text || btn.label}
                        onClick={() => handleShortcutClick(btn)}
                        className="w-full text-left px-2.5 py-1.5 rounded-[10px] text-[12.5px] flex items-center gap-2 hover:bg-[var(--rok-bg-surface-2)] text-[var(--rok-text-primary)] cursor-pointer"
                      >
                        {btn.icon && <span aria-hidden="true">{btn.icon}</span>}
                        <span className="truncate font-medium">{btn.label}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
