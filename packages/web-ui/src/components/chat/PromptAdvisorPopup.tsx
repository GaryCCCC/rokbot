import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import {
  hashAdvisorDraft,
  type AdvisorResultView,
  type AdvisorResultViewKind,
} from '@rokbot/protocol';
import { applyShortcutTextToDraft } from './PromptAdvisorToolbar';

export interface AdvisorRequestBinding {
  agentId: string;
  strategyId: string;
  strategyLabel: string;
  template: AdvisorResultViewKind;
  originalDraft: string;
  originalDraftHash: string;
}

export interface PromptAdvisorPopupProps {
  currentAgentId: string;
  currentDraft: string;
  binding: AdvisorRequestBinding;
  loading: boolean;
  error: string | null;
  result: AdvisorResultView | null;
  onStop: () => void;
  onRetry: () => void;
  onClose: () => void;
  onApplyDraft: (nextDraft: string, mode: 'replace' | 'fill' | 'append') => void;
  onCopyText: (text: string) => void;
}

function buildExplainCopyText(result: AdvisorResultView): string {
  const parts: string[] = [];
  if (result.summary.trim()) parts.push(result.summary.trim());
  for (const sec of result.sections) {
    const lines = sec.items.map((item) => `- ${item}`).join('\n');
    parts.push(lines ? `${sec.title}\n${lines}` : sec.title);
  }
  if (result.suggestedFollowUp.trim()) {
    parts.push(`建议下一句追问：${result.suggestedFollowUp.trim()}`);
  }
  return parts.join('\n\n').trim();
}

export const PromptAdvisorPopup: React.FC<PromptAdvisorPopupProps> = ({
  currentAgentId,
  currentDraft,
  binding,
  loading,
  error,
  result,
  onStop,
  onRetry,
  onClose,
  onApplyDraft,
  onCopyText,
}) => {
  const [draftOverride, setDraftOverride] = useState<{
    result: AdvisorResultView | null;
    value: string;
  }>({ result: null, value: '' });
  const editableDraft = draftOverride.result === result ? draftOverride.value : (result?.draft ?? '');
  const [diffExpanded, setDiffExpanded] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<{ text: string } | null>(null);
  const [refusalNotice, setRefusalNotice] = useState<string | null>(null);

  useEffect(() => {
    setDiffExpanded(false);
    setPendingConflict(null);
    setRefusalNotice(null);
  }, [result, binding.agentId, binding.strategyId, binding.originalDraftHash]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, false);
    return () => document.removeEventListener('keydown', onKeyDown, false);
  }, [onClose]);

  const isAgentMismatch = currentAgentId !== binding.agentId;
  const isDraftEmpty = currentDraft.trim().length === 0;
  const template: AdvisorResultViewKind = result?.template ?? binding.template;

  const guardAgentMatch = (): boolean => {
    if (isAgentMismatch) {
      setRefusalNotice('已切换对话 Bot，为防止误填已阻止回填，请复制或在新对话重新生成。');
      return false;
    }
    return true;
  };

  const requestReplaceDraft = (targetText: string) => {
    if (!guardAgentMatch()) return;
    if (!targetText.trim()) return;
    const currentHash = hashAdvisorDraft(currentDraft);
    if (currentHash !== binding.originalDraftHash) {
      setPendingConflict({ text: targetText });
      return;
    }
    onApplyDraft(targetText, 'replace');
  };

  const requestFillOrAppend = (targetText: string, mode: 'fill' | 'append') => {
    if (!guardAgentMatch()) return;
    if (!targetText.trim()) return;
    const next =
      mode === 'append' ? applyShortcutTextToDraft(currentDraft, targetText) : targetText;
    onApplyDraft(next, mode);
  };

  const showContextMeta =
    !loading &&
    !error &&
    result &&
    !result.noHistory &&
    result.contextTruncated &&
    (result.contextMessageCount ?? 0) > 0;

  return (
    <div
      data-testid="advisor-popup"
      data-template={template}
      role="dialog"
      aria-label={binding.strategyLabel}
      className="rok-composer-overlay pointer-events-auto rounded-[16px] border border-[var(--rok-border-subtle)] bg-[var(--rok-bg-card)] shadow-[0_14px_38px_rgba(0,0,0,0.16)] flex flex-col max-h-[45vh] overflow-hidden text-[var(--rok-text-primary)]"
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--rok-border-subtle)] bg-[var(--rok-bg-surface-2)]/40">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-semibold truncate">{binding.strategyLabel}</span>
          {showContextMeta && (
            <span
              data-testid="advisor-context-meta"
              className="text-[11px] text-[var(--rok-text-muted)] shrink-0"
            >
              基于最近 {result.contextMessageCount} 条对话
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="advisor-close-btn"
          aria-label="关闭参谋弹层"
          onClick={onClose}
          className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--rok-text-muted)] hover:text-[var(--rok-text-primary)] hover:bg-[var(--rok-bg-surface-2)] cursor-pointer transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Pinned draftHash conflict guard (always visible regardless of scroll position) */}
      {pendingConflict && (
        <div className="shrink-0 px-3.5 pt-2.5 bg-[var(--rok-bg-card)]">
          <div
            data-testid="advisor-draft-conflict"
            className="rounded-[12px] border border-amber-500/40 bg-amber-500/10 p-3 space-y-2"
          >
            <div className="flex items-start gap-2 text-[12.5px] font-medium text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>等待期间草稿已变更，是否覆盖当前草稿？</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-testid="advisor-conflict-overwrite"
                onClick={() => {
                  const text = pendingConflict.text;
                  setPendingConflict(null);
                  if (guardAgentMatch()) {
                    onApplyDraft(text, 'replace');
                  }
                }}
                className="h-7 px-3 rounded-full bg-amber-600 text-white text-[12px] font-medium cursor-pointer hover:bg-amber-700 transition"
              >
                覆盖
              </button>
              <button
                type="button"
                data-testid="advisor-conflict-copy"
                onClick={() => {
                  onCopyText(pendingConflict.text);
                  setPendingConflict(null);
                }}
                className="h-7 px-3 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--rok-bg-surface-2)] transition"
              >
                <Copy className="w-3 h-3" />
                <span>复制</span>
              </button>
              <button
                type="button"
                data-testid="advisor-conflict-cancel"
                onClick={() => setPendingConflict(null)}
                className="h-7 px-3 rounded-full border border-[var(--rok-border)] text-[12px] font-medium cursor-pointer hover:bg-[var(--rok-bg-surface-2)] transition"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div
        data-testid="advisor-popup-body"
        className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-3 text-[13px]"
      >
        {/* Agent switch warning */}
        {(isAgentMismatch || refusalNotice) && (
          <div
            data-testid="advisor-agent-mismatch"
            className="flex items-start gap-2 rounded-[12px] border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-700 dark:text-amber-300"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {refusalNotice ??
                '已切换对话 Bot，为防止误填已阻止回填；你仍可复制下方内容，或在新对话重新生成。'}
            </span>
          </div>
        )}

        {/* Loading state with Stop (AbortController) */}
        {loading && (
          <div
            data-testid="advisor-loading"
            className="flex items-center justify-between gap-3 py-2"
          >
            <div className="flex items-center gap-2 text-[var(--rok-text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>正在分析当前上下文（只读，不改动原草稿）…</span>
            </div>
            <button
              type="button"
              data-testid="advisor-stop-btn"
              onClick={onStop}
              className="h-7 px-2.5 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] hover:bg-[var(--rok-bg-surface-2)] text-[12px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>停止</span>
            </button>
          </div>
        )}

        {/* Error / Timeout state with Retry (never overwrites draft) */}
        {!loading && error && (
          <div
            data-testid="advisor-error"
            className="rounded-[12px] border border-red-500/30 bg-red-500/8 px-3 py-2.5 space-y-2"
          >
            <div className="text-[12.5px] text-red-700 dark:text-red-300">{error}</div>
            <div className="text-[11.5px] text-[var(--rok-text-muted)]">
              原草稿已完整保留，未做任何改动。
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="advisor-retry-btn"
                disabled={isAgentMismatch}
                onClick={() => {
                  if (!isAgentMismatch) onRetry();
                }}
                className="h-7 px-3 rounded-full bg-[var(--rok-accent)] text-[var(--rok-accent-text)] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <RefreshCw className="w-3 h-3" />
                <span>重试</span>
              </button>
              <button
                type="button"
                data-testid="advisor-error-close-btn"
                onClick={onClose}
                className="h-7 px-3 rounded-full border border-[var(--rok-border)] text-[12px] font-medium cursor-pointer hover:bg-[var(--rok-bg-surface-2)] transition"
              >
                关闭
              </button>
            </div>
          </div>
        )}

        {/* No history state */}
        {!loading && !error && result?.noHistory && (
          <div data-testid="advisor-no-history" className="py-2 space-y-2">
            <div className="font-medium text-[var(--rok-text-primary)]">
              {result.summary || '暂无上文'}
            </div>
            <div className="text-[12px] text-[var(--rok-text-muted)]">
              当前会话还没有足够对话记录，可先发消息或输入草稿后再使用。
            </div>
          </div>
        )}

        {/* Template 1: rewrite */}
        {!loading && !error && result && !result.noHistory && template === 'rewrite' && (
          <div data-testid="advisor-template-rewrite" className="space-y-2.5">
            {result.summary && (
              <div className="text-[12px] text-[var(--rok-text-secondary)]">{result.summary}</div>
            )}
            <textarea
              data-testid="advisor-rewrite-textarea"
              value={editableDraft}
              onChange={(e) => setDraftOverride({ result, value: e.target.value })}
              rows={5}
              className="w-full rounded-[12px] border border-[var(--rok-border)] bg-[var(--rok-bg-paper)] px-3 py-2 text-[13px] leading-relaxed text-[var(--rok-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--rok-blue-accent)]/35 resize-y"
            />

            {/* Collapsible original draft & changes */}
            {(binding.originalDraft.trim() || result.changes.length > 0) && (
              <div className="rounded-[12px] border border-[var(--rok-border-subtle)] bg-[var(--rok-bg-surface-2)]/40">
                <button
                  type="button"
                  data-testid="advisor-rewrite-diff-toggle"
                  aria-expanded={diffExpanded}
                  onClick={() => setDiffExpanded((v) => !v)}
                  className="w-full px-3 py-1.5 text-left text-[12px] font-medium text-[var(--rok-text-secondary)] flex items-center gap-1.5 cursor-pointer hover:text-[var(--rok-text-primary)]"
                >
                  {diffExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>查看原稿与改动说明</span>
                </button>
                {diffExpanded && (
                  <div
                    data-testid="advisor-rewrite-diff-body"
                    className="px-3 pb-2.5 pt-1 space-y-2 border-t border-[var(--rok-border-subtle)] text-[12px]"
                  >
                    {result.changes.length > 0 && (
                      <div>
                        <div className="font-semibold text-[var(--rok-text-secondary)] mb-1">
                          改动说明
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--rok-text-primary)]">
                          {result.changes.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {binding.originalDraft.trim() && (
                      <div>
                        <div className="font-semibold text-[var(--rok-text-secondary)] mb-1">
                          原稿
                        </div>
                        <pre className="whitespace-pre-wrap break-words font-sans text-[12px] text-[var(--rok-text-muted)] bg-[var(--rok-bg-card)] rounded-[8px] p-2 border border-[var(--rok-border-subtle)]">
                          {binding.originalDraft}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Template 2: options */}
        {!loading && !error && result && !result.noHistory && template === 'options' && (
          <div data-testid="advisor-template-options" className="space-y-3">
            {result.summary && (
              <div
                data-testid="advisor-options-diagnosis"
                className="text-[13px] font-medium leading-relaxed text-[var(--rok-text-primary)]"
              >
                {result.summary}
              </div>
            )}

            {result.terms.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {result.terms.map((t, idx) => (
                  <div
                    key={`${t.term}-${idx}`}
                    data-testid="advisor-term-chip"
                    className="rounded-[10px] border border-[var(--rok-border-subtle)] bg-[var(--rok-bg-surface-2)]/65 px-2.5 py-1 text-[12px]"
                  >
                    <span className="font-semibold text-[var(--rok-text-primary)]">{t.term}</span>
                    {t.explanation && (
                      <span className="text-[var(--rok-text-secondary)]">：{t.explanation}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {result.options.length > 0 && (
              <div className="space-y-2">
                {result.options.map((opt, idx) => (
                  <div
                    key={opt.id || idx}
                    data-testid={`advisor-option-card-${opt.id}`}
                    className="rounded-[12px] border border-[var(--rok-border-subtle)] bg-[var(--rok-bg-paper)] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-[var(--rok-text-primary)]">
                        {opt.label}
                      </span>
                    </div>
                    <div className="text-[12.5px] leading-relaxed whitespace-pre-wrap text-[var(--rok-text-primary)]">
                      {opt.prompt}
                    </div>
                    {opt.rationale && (
                      <div className="text-[11.5px] text-[var(--rok-text-muted)]">
                        {opt.rationale}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        data-testid={`advisor-option-copy-${opt.id}`}
                        onClick={() => onCopyText(opt.prompt)}
                        className="h-7 px-2.5 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] hover:bg-[var(--rok-bg-surface-2)] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <Copy className="w-3 h-3" />
                        <span>复制</span>
                      </button>
                      {isDraftEmpty ? (
                        <button
                          type="button"
                          data-testid={`advisor-option-fill-${opt.id}`}
                          disabled={isAgentMismatch}
                          onClick={() => requestFillOrAppend(opt.prompt, 'fill')}
                          className="h-7 px-3 rounded-full bg-[var(--rok-accent)] text-[var(--rok-accent-text)] text-[11.5px] font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          填入草稿
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            data-testid={`advisor-option-append-${opt.id}`}
                            disabled={isAgentMismatch}
                            onClick={() => requestFillOrAppend(opt.prompt, 'append')}
                            className="h-7 px-3 rounded-full bg-[var(--rok-accent)] text-[var(--rok-accent-text)] text-[11.5px] font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            追加填入
                          </button>
                          <button
                            type="button"
                            data-testid={`advisor-option-replace-${opt.id}`}
                            disabled={isAgentMismatch}
                            onClick={() => requestReplaceDraft(opt.prompt)}
                            className="h-7 px-2.5 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] hover:bg-[var(--rok-bg-surface-2)] text-[11.5px] font-medium cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            替换草稿
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Template 3: explain */}
        {!loading && !error && result && !result.noHistory && template === 'explain' && (
          <div data-testid="advisor-template-explain" className="space-y-3">
            {result.summary && (
              <div
                data-testid="advisor-explain-summary"
                className="text-[13px] font-medium leading-relaxed whitespace-pre-wrap text-[var(--rok-text-primary)]"
              >
                {result.summary}
              </div>
            )}

            {result.sections.length > 0 && (
              <div className="space-y-2">
                {result.sections.map((sec, idx) => (
                  <div
                    key={`${sec.title}-${idx}`}
                    data-testid="advisor-explain-section"
                    className="rounded-[12px] border border-[var(--rok-border-subtle)] bg-[var(--rok-bg-paper)] px-3 py-2 space-y-1"
                  >
                    <div className="text-[12px] font-semibold text-[var(--rok-text-secondary)]">
                      {sec.title}
                    </div>
                    {sec.items.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[12.5px] text-[var(--rok-text-primary)]">
                        {sec.items.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}

            {result.suggestedFollowUp.trim().length > 0 && (
              <div
                data-testid="advisor-explain-followup"
                className="rounded-[12px] border border-[#D6E8FF] dark:border-[#1D6CE0]/35 bg-[#EBF4FF]/70 dark:bg-[#1D6CE0]/12 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#1D6CE0] dark:text-[#7AB8FF]">
                    建议下一句追问
                  </div>
                  <div className="text-[12.5px] text-[var(--rok-text-primary)] mt-0.5">
                    {result.suggestedFollowUp.trim()}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="advisor-followup-fill-btn"
                  disabled={isAgentMismatch}
                  onClick={() =>
                    requestFillOrAppend(
                      result.suggestedFollowUp.trim(),
                      isDraftEmpty ? 'fill' : 'append',
                    )
                  }
                  className="h-7 px-3 rounded-full bg-[var(--rok-accent)] text-[var(--rok-accent-text)] text-[11.5px] font-semibold shrink-0 cursor-pointer transition hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  填入草稿
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sticky footer for rewrite / explain primary actions */}
      {!loading && !error && result && !result.noHistory && template === 'rewrite' && (
        <div className="shrink-0 flex items-center justify-end gap-2 px-3.5 py-2 border-t border-[var(--rok-border-subtle)] bg-[var(--rok-bg-card)]">
          <button
            type="button"
            data-testid="advisor-copy-btn"
            onClick={() => onCopyText(editableDraft)}
            className="h-8 px-3 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] hover:bg-[var(--rok-bg-surface-2)] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>复制</span>
          </button>
          <button
            type="button"
            data-testid="advisor-replace-draft-btn"
            disabled={!editableDraft.trim() || isAgentMismatch}
            onClick={() => requestReplaceDraft(editableDraft)}
            className="h-8 px-3.5 rounded-full bg-[var(--rok-accent)] text-[var(--rok-accent-text)] text-[12.5px] font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            替换草稿
          </button>
        </div>
      )}

      {!loading && !error && result && !result.noHistory && template === 'explain' && (
        <div className="shrink-0 flex items-center justify-end gap-2 px-3.5 py-2 border-t border-[var(--rok-border-subtle)] bg-[var(--rok-bg-card)]">
          <button
            type="button"
            data-testid="advisor-copy-btn"
            onClick={() => onCopyText(buildExplainCopyText(result))}
            className="h-8 px-3 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] hover:bg-[var(--rok-bg-surface-2)] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>复制</span>
          </button>
          <button
            type="button"
            data-testid="advisor-explain-close-btn"
            onClick={onClose}
            className="h-8 px-3.5 rounded-full border border-[var(--rok-border)] bg-[var(--rok-bg-card)] hover:bg-[var(--rok-bg-surface-2)] text-[12.5px] font-medium cursor-pointer transition"
          >
            关闭
          </button>
        </div>
      )}
    </div>
  );
};
