import React, { useEffect, useRef, useState } from 'react';
import { Dices, Eye, EyeOff, Lock, RotateCcw, Send } from 'lucide-react';
import {
  DIE_TYPES,
  type ChatMessage,
  type DiceCounts,
  type DieSides,
  type MessageVisibility,
  type PlayerRole,
} from '../types';

interface ChatDiceSidebarProps {
  messages: ChatMessage[];
  currentPlayerRole: PlayerRole;
  onSendChat: (content: string) => void;
  onRollDice: (
    counts: DiceCounts,
    modifier: number,
    visibility: MessageVisibility,
    label: string
  ) => void;
}

const EMPTY_COUNTS: DiceCounts = {
  4: 0,
  6: 0,
  8: 0,
  10: 0,
  12: 0,
  20: 0,
  100: 0,
};

export const ChatDiceSidebar: React.FC<ChatDiceSidebarProps> = ({
  messages,
  currentPlayerRole,
  onSendChat,
  onRollDice,
}) => {
  const [counts, setCounts] = useState<DiceCounts>({ ...EMPTY_COUNTS, 20: 1 });
  const [modifier, setModifier] = useState(0);
  const [rollLabel, setRollLabel] = useState('');
  const [visibility, setVisibility] = useState<MessageVisibility>('public');
  const [chatInput, setChatInput] = useState('');

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const totalDiceSelected = DIE_TYPES.reduce((sum, s) => sum + (counts[s] || 0), 0);

  const adjustDie = (sides: DieSides, delta: number) => {
    setCounts((prev) => {
      const next = Math.max(0, Math.min(30, (prev[sides] || 0) + delta));
      return { ...prev, [sides]: next };
    });
  };

  const handleRoll = () => {
    if (totalDiceSelected === 0) return;
    onRollDice(counts, modifier, visibility, rollLabel);
  };

  const handleResetDice = () => {
    setCounts({ ...EMPTY_COUNTS });
    setModifier(0);
    setRollLabel('');
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  const formulaParts = DIE_TYPES.filter((s) => counts[s] > 0).map((s) => `${counts[s]}d${s}`);
  if (modifier > 0) formulaParts.push(`+${modifier}`);
  if (modifier < 0) formulaParts.push(`-${Math.abs(modifier)}`);
  const formulaPreview =
    formulaParts.length > 0 ? formulaParts.join(' + ').replace(' + -', ' - ') : 'No dice selected';

  return (
    <aside className="flex flex-col h-full bg-[var(--color-background-primary)] border-l border-[var(--color-border)] overflow-hidden">
      {/* Multi-Dice Roller Workbench */}
      <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-surface)] shrink-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Dices className="w-4 h-4 text-[var(--color-accent)]" />
            <h2 className="text-sm font-semibold text-[var(--color-accent)]">Dice Tray</h2>
          </div>
          {/* Visibility segmented toggle */}
          <div className="flex items-center p-0.5 rounded-md bg-[var(--color-input)] border border-[var(--color-border)]">
            <button
              type="button"
              onClick={() => setVisibility('public')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                visibility === 'public'
                  ? 'bg-[var(--color-background-subnav)] text-[var(--color-font)] font-semibold'
                  : 'text-[var(--color-font-muted)] hover:text-[var(--color-font)]'
              }`}
              title="Visible to all players in the room"
            >
              <Eye className="w-3 h-3" />
              Public
            </button>
            <button
              type="button"
              onClick={() => setVisibility('dm_only')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                visibility === 'dm_only'
                  ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
                  : 'text-[var(--color-font-muted)] hover:text-[var(--color-font)]'
              }`}
              title="Private to you and the DM only"
            >
              <EyeOff className="w-3 h-3" />
              {currentPlayerRole === 'dm' ? 'DM Only' : 'Player + DM'}
            </button>
          </div>
        </div>

        {/* Die Type Grid: d4, d6, d8, d10, d12, d20, d100 */}
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {DIE_TYPES.map((sides) => {
            const count = counts[sides] || 0;
            return (
              <div
                key={sides}
                className={`flex items-center justify-between rounded-md border px-1.5 py-1 transition-colors ${
                  count > 0
                    ? 'bg-[var(--color-secret-bg)] border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'bg-[var(--color-input)] border-[var(--color-border)] text-[var(--color-font)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => adjustDie(sides, -1)}
                  disabled={count === 0}
                  aria-label={`Decrease d${sides}`}
                  className="w-5 h-6 flex items-center justify-center rounded text-xs text-[var(--color-font-muted)] hover:text-[var(--color-font)] disabled:opacity-30 cursor-pointer"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => adjustDie(sides, 1)}
                  className="flex flex-col items-center leading-tight px-0.5 cursor-pointer"
                  title={`Add d${sides}`}
                >
                  <span className="text-[11px] font-mono-tabular font-semibold">d{sides}</span>
                  <span className="text-[10px] font-mono-tabular text-[var(--color-font-muted)]">
                    {count > 0 ? `×${count}` : '0'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => adjustDie(sides, 1)}
                  aria-label={`Increase d${sides}`}
                  className="w-5 h-6 flex items-center justify-center rounded text-xs text-[var(--color-font-muted)] hover:text-[var(--color-font)] cursor-pointer"
                >
                  +
                </button>
              </div>
            );
          })}

          {/* Modifier box in the 8th slot of 4x2 grid */}
          <div className="flex items-center justify-between rounded-md border border-[var(--color-border)] bg-[var(--color-input)] px-1.5 py-1">
            <span className="text-[10px] text-[var(--color-font-muted)] pl-1">Mod</span>
            <input
              type="number"
              min={-99}
              max={99}
              value={modifier}
              onChange={(e) => setModifier(Number(e.target.value) || 0)}
              aria-label="Roll modifier"
              className="w-10 bg-transparent text-right text-xs font-mono-tabular text-[var(--color-font)] focus:outline-none pr-1"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={48}
            value={rollLabel}
            onChange={(e) => setRollLabel(e.target.value)}
            placeholder="Roll label (optional, e.g. Stealth)"
            className="flex-1 min-w-0 px-2.5 py-2 rounded-md bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
          />
          <button
            type="button"
            onClick={handleResetDice}
            title="Clear dice selection"
            className="p-2 rounded-md bg-[var(--color-input)] border border-[var(--color-border)] text-[var(--color-font-muted)] hover:text-[var(--color-font)] hover:border-[var(--color-accent)] transition-colors shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRoll}
            disabled={totalDiceSelected === 0}
            className="px-3.5 py-2 rounded-md bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-40 text-xs font-semibold text-[var(--color-accent-contrast)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Roll
          </button>
        </div>
        <div className="mt-2 text-[11px] font-mono-tabular text-[var(--color-font-muted)] truncate">
          Queue: <span className="text-[var(--color-font)]">{formulaPreview}</span>
        </div>
      </div>

      {/* Chat & Roll Log Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--color-font-muted)]">
            No messages or dice rolls yet. Roll dice above or send a message below.
          </div>
        ) : (
          messages.map((msg) => {
            const timeStr = new Date(msg.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            if (msg.messageType === 'system') {
              return (
                <div key={msg.id} className="py-1 text-xs text-[var(--color-font-muted)] flex items-center gap-2">
                  <span className="font-mono-tabular text-[11px]">{timeStr}</span>
                  <span>{msg.content}</span>
                </div>
              );
            }

            const isSecret = msg.visibility === 'dm_only';

            return (
              <div
                key={msg.id}
                className={`rounded-lg p-3 border ${
                  isSecret
                    ? 'bg-[var(--color-secret-bg)] border-[var(--color-secret-border)]'
                    : 'bg-[var(--color-surface)] border-[var(--color-border)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`font-semibold truncate ${
                        msg.senderRole === 'dm' ? 'text-[var(--color-accent)]' : 'text-[var(--color-font)]'
                      }`}
                    >
                      {msg.senderName}
                    </span>
                    <span aria-hidden="true" className="text-[var(--color-font-muted)]">·</span>
                    <span className="text-[var(--color-font-muted)] text-[11px]">
                      {msg.senderRole === 'dm' ? 'DM' : 'Player'}
                    </span>
                    {isSecret && (
                      <>
                        <span aria-hidden="true" className="text-[var(--color-font-muted)]">·</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-accent)] font-medium">
                          <Lock className="w-3 h-3" />
                          Secret (DM)
                        </span>
                      </>
                    )}
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[var(--color-font-muted)] shrink-0">
                    {timeStr}
                  </span>
                </div>

                {msg.messageType === 'chat' ? (
                  <p className="text-sm text-[var(--color-font)] break-words leading-relaxed">{msg.content}</p>
                ) : (
                  msg.dicePayload && (
                    <div className="mt-1.5">
                      {msg.dicePayload.label && (
                        <div className="text-xs font-medium text-[var(--color-font)] mb-1.5">
                          {msg.dicePayload.label}
                        </div>
                      )}
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="space-y-1 text-xs font-mono-tabular text-[var(--color-font-muted)]">
                          {msg.dicePayload.groups.map((g) => (
                            <div key={g.sides} className="flex items-center gap-1.5 flex-wrap">
                              <span>
                                {g.count}d{g.sides}:
                              </span>
                              <span className="text-[var(--color-font)]">[{g.rolls.join(', ')}]</span>
                            </div>
                          ))}
                          {msg.dicePayload.modifier !== 0 && (
                            <div>
                              Modifier:{' '}
                              <span className="text-[var(--color-font)]">
                                {msg.dicePayload.modifier > 0
                                  ? `+${msg.dicePayload.modifier}`
                                  : msg.dicePayload.modifier}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-[var(--color-font-muted)]">Total</div>
                          <div className="text-xl font-bold font-mono-tabular text-[var(--color-accent)]">
                            {msg.dicePayload.total}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                )}
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Chat Composer */}
      <form
        onSubmit={handleSendChat}
        className="p-3 border-t border-[var(--color-border)] bg-[var(--color-surface)] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          maxLength={500}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="Message the table..."
          className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
        />
        <button
          type="submit"
          disabled={!chatInput.trim()}
          aria-label="Send message"
          className="p-2.5 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-40 text-[var(--color-accent-contrast)] transition-colors shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
};
