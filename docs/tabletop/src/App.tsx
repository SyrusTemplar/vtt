/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import type { ActiveRoomSession } from './p2p/protocol';
import { PlayerEntryPage } from './components/PlayerEntryPage';
import { DmEntryPage } from './components/DmEntryPage';
import { GameRoom } from './components/GameRoom';

function detectDmRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    pathname.endsWith('/dm') ||
    pathname.endsWith('/dm/') ||
    pathname.endsWith('/dm.html') ||
    hash.startsWith('#/dm') ||
    params.has('dm') ||
    params.get('role') === 'dm'
  );
}

export default function App() {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialRoomCode = initialParams?.get('room') ?? '';

  const [entryPage, setEntryPage] = useState<'player' | 'dm'>(() =>
    detectDmRoute() ? 'dm' : 'player'
  );
  const [session, setSession] = useState<ActiveRoomSession | null>(null);

  const handleAuthenticated = (nextSession: ActiveRoomSession) => {
    setSession(nextSession);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('room', nextSession.auth.roomId);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // Ignore SecurityError on strict file:// origins
      }
    }
  };

  const handleLeaveRoom = () => {
    const wasDm = session?.auth.role === 'dm';
    session?.transport.close();
    setSession(null);
    setEntryPage(wasDm ? 'dm' : 'player');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      } catch {
        // Ignore SecurityError on strict file:// origins
      }
    }
  };

  if (session) {
    return (
      <GameRoom
        auth={session.auth}
        initialState={session.initialState}
        transport={session.transport}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }

  if (entryPage === 'dm') {
    return (
      <DmEntryPage
        initialRoomCode={initialRoomCode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <PlayerEntryPage
      initialRoomCode={initialRoomCode}
      onAuthenticated={handleAuthenticated}
    />
  );
}
