import React, { useEffect, useState } from 'react';
import { ArrowRight, Crown, FileText, Globe, Plus, Upload } from 'lucide-react';
import type { MapFileSummary } from '../types';
import type { ActiveRoomSession } from '../p2p/protocol';
import { createHostedP2PRoom } from '../p2p/roomHost';
import { joinHostedP2PRoom } from '../p2p/roomClient';
import { MAP_PRESETS } from '../constants/presets';
import { parseMapConfigText } from '../utils/mapConfigParser';
import { fetchRemoteMapTextBrowser, listStaticPremadeMaps } from '../utils/staticMaps';
import { ThemeToggleButton } from './ThemeToggleButton';

interface DmEntryPageProps {
  initialRoomCode?: string;
  onAuthenticated: (session: ActiveRoomSession) => void;
}

export const DmEntryPage: React.FC<DmEntryPageProps> = ({
  initialRoomCode = '',
  onAuthenticated,
}) => {
  const [premadeMaps, setPremadeMaps] = useState<MapFileSummary[]>([]);
  const [premadeTexts, setPremadeTexts] = useState<Record<string, string>>({});
  const [submittingHost, setSubmittingHost] = useState(false);
  const [submittingRejoin, setSubmittingRejoin] = useState(false);
  const [fetchingRemote, setFetchingRemote] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceStatus, setSourceStatus] = useState<string | null>(null);

  // Unified Host / DM room fields (defaults: 30 cols, 30 lines, 70 DPI)
  const [roomName, setRoomName] = useState('Stone Keep Encounter');
  const [dmName, setDmName] = useState('Dungeon Master');
  const [dmPasscode, setDmPasscode] = useState('');
  const [selectedMapFile, setSelectedMapFile] = useState('stone_keep.txt');
  const [remoteConfigUrl, setRemoteConfigUrl] = useState('');
  const [loadedConfigText, setLoadedConfigText] = useState('');
  const [loadedTokenCount, setLoadedTokenCount] = useState<number | null>(null);
  const [bgImageUrl, setBgImageUrl] = useState(MAP_PRESETS[0].url);
  const [gridCols, setGridCols] = useState(30);
  const [gridRows, setGridRows] = useState(30);
  const [squareDpi, setSquareDpi] = useState(70);

  // Rejoin existing room as Co-DM (same unified DM page)
  const [rejoinCode, setRejoinCode] = useState(initialRoomCode.toUpperCase());
  const [rejoinPasscode, setRejoinPasscode] = useState('');

  useEffect(() => {
    listStaticPremadeMaps()
      .then(({ summaries, texts }) => {
        setPremadeMaps(summaries);
        setPremadeTexts(texts);
        if (summaries.length > 0) {
          const first = summaries[0];
          setSelectedMapFile(first.filename);
          setRoomName(first.roomName);
          setGridCols(first.gridCols);
          setGridRows(first.gridRows);
          setSquareDpi(first.squareDpi);
          setBgImageUrl(first.battlemapUrl);
          setLoadedTokenCount(first.tokenCount);
          setSourceStatus(`Selected maps/${first.filename}`);
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectPremadeMap = (filename: string) => {
    setError(null);
    setSelectedMapFile(filename);
    setLoadedConfigText('');
    const found = premadeMaps.find((m) => m.filename === filename);
    if (found) {
      setRoomName(found.roomName);
      setGridCols(found.gridCols);
      setGridRows(found.gridRows);
      setSquareDpi(found.squareDpi);
      setBgImageUrl(found.battlemapUrl);
      setLoadedTokenCount(found.tokenCount);
      setSourceStatus(`Selected maps/${found.filename}`);
    }
  };

  const handleUploadTxtFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const text = await file.text();
    const parsed = parseMapConfigText(text);
    setLoadedConfigText(text);
    setSelectedMapFile('');
    setRoomName(parsed.roomName);
    setGridCols(parsed.gridCols);
    setGridRows(parsed.gridRows);
    setSquareDpi(parsed.squareDpi);
    setBgImageUrl(parsed.battlemapUrl);
    setLoadedTokenCount(parsed.tokens.length);
    setSourceStatus(`Loaded local file ${file.name} (${parsed.tokens.length} tokens)`);
    e.target.value = '';
  };

  const handleFetchRemoteTxt = async () => {
    const url = remoteConfigUrl.trim();
    if (!url) {
      setError('Enter a remote .txt file URL first.');
      return;
    }
    setError(null);
    setFetchingRemote(true);
    try {
      const text = await fetchRemoteMapTextBrowser(url);
      const parsed = parseMapConfigText(text);
      setLoadedConfigText(text);
      setSelectedMapFile('');
      setRoomName(parsed.roomName);
      setGridCols(parsed.gridCols);
      setGridRows(parsed.gridRows);
      setSquareDpi(parsed.squareDpi);
      setBgImageUrl(parsed.battlemapUrl);
      setLoadedTokenCount(parsed.tokens.length);
      setSourceStatus(`Loaded remote config (${parsed.tokens.length} tokens)`);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not load remote initialization text file.'
      );
    } finally {
      setFetchingRemote(false);
    }
  };

  const handleHostAndEnter = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingHost(true);
    try {
      let configText = loadedConfigText;
      if (!configText && selectedMapFile && premadeTexts[selectedMapFile]) {
        configText = premadeTexts[selectedMapFile];
      } else if (!configText && !selectedMapFile && remoteConfigUrl.trim()) {
        configText = await fetchRemoteMapTextBrowser(remoteConfigUrl.trim());
      }

      const hosted = await createHostedP2PRoom({
        roomName,
        dmName,
        dmPasscode: dmPasscode.trim() || undefined,
        bgImageUrl: bgImageUrl.trim(),
        gridCols,
        gridRows,
        cellSize: squareDpi,
        configText: configText || undefined,
      });
      onAuthenticated(hosted);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not open WebRTC host room.'
      );
    } finally {
      setSubmittingHost(false);
    }
  };

  const handleRejoinDm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = rejoinCode.trim().toUpperCase();
    if (!code) {
      setError('Enter a valid room code to join.');
      return;
    }
    setSubmittingRejoin(true);
    try {
      const joined = await joinHostedP2PRoom({
        roomId: code,
        playerName: dmName,
        role: 'dm',
        dmPasscode: rejoinPasscode,
      });
      onAuthenticated(joined);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not enter room as Co-DM.'
      );
    } finally {
      setSubmittingRejoin(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--color-background-primary)] text-[var(--color-font)] flex flex-col relative">
      <div className="flex justify-end px-6 pt-5">
        <ThemeToggleButton showLabel />
      </div>

      <main className="flex-1 flex items-center justify-center px-6 py-8">
        <section className="w-full max-w-2xl bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 sm:p-8 shadow-xl space-y-7">
          <div>
            <div className="flex items-center gap-2 text-[var(--color-accent)] text-xs font-semibold mb-1.5">
              <Crown className="w-4 h-4" />
              <span>DM &amp; Host Control</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--color-accent)] tracking-tight text-balance">
              Host &amp; Manage Your Game Room
            </h1>
            <p className="mt-1.5 text-sm text-[var(--color-font-muted)]">
              As the DM your browser hosts the session peer-to-peer with no backend server. Configure the battle map, keep this tab open during play, and share the room code with your players.
            </p>
          </div>

          {error && (
            <div className="px-4 py-3 rounded-lg bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-sm text-[var(--color-danger-text)]">
              {error}
            </div>
          )}

          {/* Unified Host + DM Launch Form */}
          <form onSubmit={handleHostAndEnter} className="space-y-5">
            <div className="p-4 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[var(--color-font)] flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[var(--color-accent)]" />
                  Initialization Text File (.txt)
                </span>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--color-background-nav)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-[var(--color-font)] cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                  <span>Upload Local .txt</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    onChange={handleUploadTxtFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-[var(--color-font-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={remoteConfigUrl}
                    onChange={(e) => setRemoteConfigUrl(e.target.value)}
                    placeholder="Remote .txt URL (https://example.com/maps/keep.txt)"
                    className="w-full pl-8 pr-3 py-2 rounded-md bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleFetchRemoteTxt}
                  disabled={fetchingRemote}
                  className="px-3.5 py-2 rounded-md bg-[var(--color-background-nav)] hover:bg-[var(--color-background-subnav)] border border-[var(--color-border)] hover:border-[var(--color-accent)] disabled:opacity-50 text-xs font-medium text-[var(--color-font)] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  {fetchingRemote ? 'Loading...' : 'Load URL'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {premadeMaps.map((m) => (
                  <button
                    key={m.filename}
                    type="button"
                    onClick={() => handleSelectPremadeMap(m.filename)}
                    className={`px-3 py-1.5 rounded-md border text-xs font-mono-tabular transition-colors cursor-pointer ${
                      selectedMapFile === m.filename && !loadedConfigText
                        ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
                        : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-font)] hover:border-[var(--color-accent)]'
                    }`}
                  >
                    maps/{m.filename} ({m.gridCols}×{m.gridRows} · {m.tokenCount} tokens)
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMapFile('');
                    setLoadedConfigText('');
                    setLoadedTokenCount(0);
                    setSourceStatus('Blank map (configure manually)');
                  }}
                  className={`px-3 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                    !selectedMapFile && !loadedConfigText
                      ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
                      : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-font)] hover:border-[var(--color-accent)]'
                  }`}
                >
                  Blank Map
                </button>
              </div>

              {sourceStatus && (
                <div className="text-[11px] font-mono-tabular text-[var(--color-font-muted)]">
                  Active config: <span className="text-[var(--color-font)] font-medium">{sourceStatus}</span>
                  {loadedTokenCount !== null && ` · ${loadedTokenCount} initial tokens`}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                  Room Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] focus:outline-none focus:border-[var(--color-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                  DM Display Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={dmName}
                  onChange={(e) => setDmName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] focus:outline-none focus:border-[var(--color-accent)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                Co-DM Passcode (optional — auto-generated if left blank)
              </label>
              <input
                type="password"
                maxLength={64}
                value={dmPasscode}
                onChange={(e) => setDmPasscode(e.target.value)}
                placeholder="Secret passcode if you connect a second DM device"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                Battlemap Link (remotely hosted URL or starter map)
              </label>
              <input
                type="text"
                required
                value={bgImageUrl}
                onChange={(e) => setBgImageUrl(e.target.value)}
                placeholder="https://example.com/battlemap.jpg"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] font-mono-tabular focus:outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                  Columns (A, B, C...)
                </label>
                <input
                  type="number"
                  min={4}
                  max={52}
                  value={gridCols}
                  onChange={(e) => setGridCols(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] font-mono-tabular focus:outline-none focus:border-[var(--color-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                  Lines / Rows (1, 2, 3...)
                </label>
                <input
                  type="number"
                  min={4}
                  max={40}
                  value={gridRows}
                  onChange={(e) => setGridRows(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] font-mono-tabular focus:outline-none focus:border-[var(--color-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">
                  Square DPI (px/sq)
                </label>
                <input
                  type="number"
                  min={28}
                  max={160}
                  value={squareDpi}
                  onChange={(e) => setSquareDpi(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)] font-mono-tabular focus:outline-none focus:border-[var(--color-accent)]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingHost}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-50 text-sm font-semibold text-[var(--color-accent-contrast)] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{submittingHost ? 'Starting P2P Host...' : 'Host & Enter Game Room as DM'}</span>
            </button>
          </form>

          {/* Compact Join as Co-DM on an active hosted room */}
          <form onSubmit={handleRejoinDm} className="pt-6 border-t border-[var(--color-border)] space-y-3">
            <h2 className="text-xs font-semibold text-[var(--color-accent)]">
              Connect Another Device as Co-DM to an Active Room
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                type="text"
                required
                maxLength={12}
                value={rejoinCode}
                onChange={(e) => setRejoinCode(e.target.value.toUpperCase())}
                placeholder="Room Code"
                className="sm:col-span-4 px-3 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)] font-mono-tabular uppercase tracking-widest placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
              />
              <input
                type="password"
                required
                value={rejoinPasscode}
                onChange={(e) => setRejoinPasscode(e.target.value)}
                placeholder="DM Passcode"
                className="sm:col-span-5 px-3 py-2.5 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
              />
              <button
                type="submit"
                disabled={submittingRejoin}
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[var(--color-background-nav)] hover:bg-[var(--color-background-subnav)] border border-[var(--color-border)] hover:border-[var(--color-accent)] disabled:opacity-50 text-xs font-semibold text-[var(--color-font)] transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>{submittingRejoin ? 'Joining...' : 'Join'}</span>
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
};
