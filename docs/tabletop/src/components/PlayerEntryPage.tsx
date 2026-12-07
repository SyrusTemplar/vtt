import React, { useState } from 'react';
import { ArrowRight, Shield } from 'lucide-react';
import type { ActiveRoomSession } from '../p2p/protocol';
import { joinHostedP2PRoom } from '../p2p/roomClient';
import { PLAYER_COLORS } from '../constants/presets';
import { ThemeToggleButton } from './ThemeToggleButton';

interface PlayerEntryPageProps {
  initialRoomCode?: string;
  onAuthenticated: (session: ActiveRoomSession) => void;
}

export const PlayerEntryPage: React.FC<PlayerEntryPageProps> = ({
  initialRoomCode = '',
  onAuthenticated,
}) => {
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [playerName, setPlayerName] = useState('Adventurer');
  const [color, setColor] = useState(PLAYER_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = roomCode.trim().toUpperCase();
    if (!code) {
      setError('Enter the room code shared by your DM.');
      return;
    }

    setSubmitting(true);
    try {
      const joined = await joinHostedP2PRoom({
        roomId: code,
        playerName,
        role: 'player',
        color,
      });
      onAuthenticated(joined);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not connect to the DM host room.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--color-background-primary)] text-[var(--color-font)] flex flex-col relative">
      <div className="flex justify-end px-6 pt-5">
        <ThemeToggleButton showLabel />
      </div>

      <main className="flex-1 flex items-center justify-center px-6 py-8">
        <section className="w-full max-w-lg bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 sm:p-8 shadow-xl">
          <div className="flex items-center gap-2 text-[var(--color-link)] text-xs font-semibold mb-2">
            <Shield className="w-4 h-4" />
            <span>Player Portal</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--color-accent)] tracking-tight text-balance">
            Join a Game Room
          </h1>
          <p className="mt-2 text-sm text-[var(--color-font-muted)] leading-relaxed">
            Enter the room code from your Dungeon Master to join the live battle map, move your assigned tokens, and roll dice.
          </p>

          {error && (
            <div className="mt-5 px-4 py-3 rounded-lg bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-sm text-[var(--color-danger-text)]">
              {error}
            </div>
          )}

          <form onSubmit={handleJoin} className="mt-6 space-y-5">
            <div>
              <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                Room Code
              </label>
              <input
                type="text"
                required
                maxLength={12}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="e.g. K9X4M2"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] font-mono-tabular uppercase tracking-widest placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                Player Name
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Adventurer"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--color-font)] mb-2">
                Player Accent Color
              </span>
              <div className="flex items-center gap-2.5 flex-wrap">
                {PLAYER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    aria-label={`Select color ${hex}`}
                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                      color === hex
                        ? 'border-[var(--color-accent)] scale-110'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-50 text-sm font-semibold text-[var(--color-accent-contrast)] transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>{submitting ? 'Connecting to Room...' : 'Enter Game Room'}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};
