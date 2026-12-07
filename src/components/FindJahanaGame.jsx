import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  RotateCcw,
  Volume2,
  VolumeX,
  Heart,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trophy,
  Timer,
  Play,
  Crown,
  Loader2,
  Globe,
  HardDrive,
  Users
} from 'lucide-react';
import { playSound } from '../utils/audioFx';
import {
  fetchLeaderboard,
  findExistingScoreByName,
  submitLeaderboardScore,
  isCloudLeaderboardEnabled
} from '../utils/leaderboard';

const ROUND_DURATION = 60; // 60-second timed rush
const GIFT_POINTS = 25;
const MAZE_BASE_POINTS = 100;
const MAZE_STEP_BONUS = 25;

// Dynamic Seeded Maze Generator (Randomized on every maze, 100% solvable)
function generateRandomMaze(rows, cols) {
  let seed = Math.floor(Math.random() * 9000000) + 1000000;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  const grid = Array.from({ length: rows }, () => Array(cols).fill(1));

  function carve(r, c) {
    grid[r][c] = 0;
    const dirs = [
      [-2, 0],
      [2, 0],
      [0, -2],
      [0, 2],
    ].sort(() => rng() - 0.5);

    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr > 0 && nr < rows - 1 && nc > 0 && nc < cols - 1 && grid[nr][nc] === 1) {
        grid[r + dr / 2][c + dc / 2] = 0;
        carve(nr, nc);
      }
    }
  }

  carve(1, 1);
  grid[rows - 2][cols - 2] = 0;
  return grid;
}

// Randomly place gifts in reachable dead-end alcoves
function pickRandomAlcoves(grid, startR, startC, targetR, targetC, count) {
  const alcoves = [];
  const rows = grid.length;
  const cols = grid[0].length;

  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] === 0) {
        if ((r === startR && c === startC) || (r === targetR && c === targetC)) continue;

        let wallCount = 0;
        if (grid[r - 1][c] === 1) wallCount++;
        if (grid[r + 1][c] === 1) wallCount++;
        if (grid[r][c - 1] === 1) wallCount++;
        if (grid[r][c + 1] === 1) wallCount++;

        if (wallCount >= 3) {
          alcoves.push({ r, c });
        }
      }
    }
  }

  for (let i = alcoves.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [alcoves[i], alcoves[j]] = [alcoves[j], alcoves[i]];
  }

  const icons = ['🌸', '💍', '💌', '🎁'];
  return alcoves.slice(0, count).map((cell, i) => ({
    ...cell,
    icon: icons[i % icons.length],
  }));
}

function getMazeConfig(clearedCount) {
  const sizes = [13, 15, 17, 19, 21];
  const size = sizes[Math.min(clearedCount, sizes.length - 1)];
  const giftCount = size >= 17 ? 4 : 3;
  return { size, giftCount };
}

function createMazeForIndex(clearedCount) {
  const { size, giftCount } = getMazeConfig(clearedCount);
  const grid = generateRandomMaze(size, size);
  const start = [1, 1];
  const target = [size - 2, size - 2];
  const items = pickRandomAlcoves(grid, start[0], start[1], target[0], target[1], giftCount);
  return { grid, start, target, items, size };
}

export default function FindJahanaGame() {
  const [activeView, setActiveView] = useState('play'); // 'play' | 'leaderboard'
  const [gameStatus, setGameStatus] = useState('idle'); // 'idle' | 'playing' | 'gameover'
  const [timeLeft, setTimeLeft] = useState(ROUND_DURATION);
  const [score, setScore] = useState(0);
  const [mazesCleared, setMazesCleared] = useState(0);
  const [giftsCollected, setGiftsCollected] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [flashMsg, setFlashMsg] = useState('');

  const [levelData, setLevelData] = useState(() => createMazeForIndex(0));
  const [playerPos, setPlayerPos] = useState([1, 1]);
  const [collectedInMaze, setCollectedInMaze] = useState(() => new Set());
  const [visitedTiles, setVisitedTiles] = useState(() => new Set(['1,1']));

  // Leaderboard & submission state
  const [leaderboard, setLeaderboard] = useState([]);
  const [teamTotals, setTeamTotals] = useState({
    groom: 0,
    bride: 0,
    groomPlayers: 0,
    bridePlayers: 0,
  });
  const [boardSource, setBoardSource] = useState(isCloudLeaderboardEnabled() ? 'cloud' : 'local');
  const [isLoadingBoard, setIsLoadingBoard] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [playerSide, setPlayerSide] = useState('');
  const [showSideScores, setShowSideScores] = useState(false);
  const [sideFilter, setSideFilter] = useState('all'); // 'all' | 'groom' | 'bride'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastSavedId, setLastSavedId] = useState(null);
  const [saveStatusMsg, setSaveStatusMsg] = useState('');
  const [pendingDuplicate, setPendingDuplicate] = useState(null);
  const [isPhoneOrTouch, setIsPhoneOrTouch] = useState(() => {
    if (typeof window === 'undefined') return true;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    const noHover = window.matchMedia?.('(hover: none)').matches;
    return Boolean(coarse || noHover || window.innerWidth < 768);
  });

  // Refs for deterministic movement without stale closures
  const playerPosRef = useRef(playerPos);
  const levelDataRef = useRef(levelData);
  const collectedMazeRef = useRef(collectedInMaze);
  const mazesClearedRef = useRef(mazesCleared);
  const gameStatusRef = useRef(gameStatus);
  const holdIntervalRef = useRef(null);
  const touchStartRef = useRef({ x: 0, y: 0 });
  const touchMovedRef = useRef(false);
  const flashTimerRef = useRef(null);
  const nameInputRef = useRef(null);

  playerPosRef.current = playerPos;
  levelDataRef.current = levelData;
  collectedMazeRef.current = collectedInMaze;
  mazesClearedRef.current = mazesCleared;
  gameStatusRef.current = gameStatus;

  const stopHoldMove = useCallback(() => {
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  const showFlash = useCallback((msg) => {
    setFlashMsg(msg);
    clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashMsg(''), 1100);
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    setIsLoadingBoard(true);
    const { entries, teamTotals: totals, source } = await fetchLeaderboard();
    setLeaderboard(entries);
    if (totals) setTeamTotals(totals);
    setBoardSource(source);
    setIsLoadingBoard(false);
  }, []);

  useEffect(() => {
    refreshLeaderboard();
    const updateDeviceMode = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches;
      const noHover = window.matchMedia?.('(hover: none)').matches;
      setIsPhoneOrTouch(Boolean(coarse || noHover || window.innerWidth < 768));
    };
    updateDeviceMode();
    window.addEventListener('resize', updateDeviceMode);
    return () => {
      window.removeEventListener('resize', updateDeviceMode);
      stopHoldMove();
      clearTimeout(flashTimerRef.current);
    };
  }, [refreshLeaderboard, stopHoldMove]);

  // 60-second countdown timer
  useEffect(() => {
    if (gameStatus !== 'playing') return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          stopHoldMove();
          gameStatusRef.current = 'gameover';
          setGameStatus('gameover');
          if (soundEnabled) playSound.celebration();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [gameStatus, soundEnabled, stopHoldMove]);

  const startRush = useCallback(() => {
    const firstMaze = createMazeForIndex(0);
    levelDataRef.current = firstMaze;
    playerPosRef.current = firstMaze.start;
    collectedMazeRef.current = new Set();
    mazesClearedRef.current = 0;
    gameStatusRef.current = 'playing';

    setLevelData(firstMaze);
    setPlayerPos(firstMaze.start);
    setCollectedInMaze(new Set());
    setVisitedTiles(new Set([`${firstMaze.start[0]},${firstMaze.start[1]}`]));
    setScore(0);
    setMazesCleared(0);
    setGiftsCollected(0);
    setTimeLeft(ROUND_DURATION);
    setSubmitError('');
    setLastSavedId(null);
    setSaveStatusMsg('');
    setPendingDuplicate(null);
    setFlashMsg('');
    setActiveView('play');
    setGameStatus('playing');
    if (soundEnabled) playSound.gameStart();
  }, [soundEnabled]);

  const advanceToNextMaze = useCallback(
    (nextClearedCount) => {
      const nextMaze = createMazeForIndex(nextClearedCount);
      levelDataRef.current = nextMaze;
      playerPosRef.current = nextMaze.start;
      collectedMazeRef.current = new Set();

      setLevelData(nextMaze);
      setPlayerPos(nextMaze.start);
      setCollectedInMaze(new Set());
      setVisitedTiles(new Set([`${nextMaze.start[0]},${nextMaze.start[1]}`]));
    },
    []
  );

  const applyPositionOutcome = useCallback(
    (nr, nc) => {
      const currentMaze = levelDataRef.current;
      playerPosRef.current = [nr, nc];
      setPlayerPos([nr, nc]);

      setVisitedTiles((prev) => {
        if (prev.has(`${nr},${nc}`)) return prev;
        const next = new Set(prev);
        next.add(`${nr},${nc}`);
        return next;
      });

      const key = `${nr},${nc}`;
      const gift = currentMaze.items.find(
        (it) => it.r === nr && it.c === nc && !collectedMazeRef.current.has(key)
      );
      if (gift) {
        const nextCollected = new Set(collectedMazeRef.current);
        nextCollected.add(key);
        collectedMazeRef.current = nextCollected;
        setCollectedInMaze(nextCollected);
        setGiftsCollected((g) => g + 1);
        setScore((s) => s + GIFT_POINTS);
        showFlash(`+${GIFT_POINTS} ${gift.icon}`);
        if (soundEnabled) playSound.itemCollect();
      } else if (nr !== currentMaze.target[0] || nc !== currentMaze.target[1]) {
        if (soundEnabled) playSound.step();
      }

      if (nr === currentMaze.target[0] && nc === currentMaze.target[1]) {
        const clearedSoFar = mazesClearedRef.current;
        const mazePoints = MAZE_BASE_POINTS + clearedSoFar * MAZE_STEP_BONUS;
        const nextCleared = clearedSoFar + 1;
        mazesClearedRef.current = nextCleared;

        setMazesCleared(nextCleared);
        setScore((s) => s + mazePoints);
        showFlash(`+${mazePoints} Maze Cleared!`);
        if (soundEnabled) playSound.celebration();
        advanceToNextMaze(nextCleared);
      }
    },
    [advanceToNextMaze, showFlash, soundEnabled]
  );

  const stepMove = useCallback(
    (dRow, dCol) => {
      if (gameStatusRef.current !== 'playing') return false;

      const [r, c] = playerPosRef.current;
      const currentMaze = levelDataRef.current;
      const nr = r + dRow;
      const nc = c + dCol;

      if (
        nr < 0 ||
        nr >= currentMaze.grid.length ||
        nc < 0 ||
        nc >= currentMaze.grid[0].length ||
        currentMaze.grid[nr][nc] === 1
      ) {
        return false;
      }

      applyPositionOutcome(nr, nc);
      return true;
    },
    [applyPositionOutcome]
  );

  // Corridor sliding on touch swipe
  const slideMove = useCallback(
    (dRow, dCol) => {
      if (gameStatusRef.current !== 'playing') return;

      const currentMaze = levelDataRef.current;
      let [r, c] = playerPosRef.current;
      let count = 0;
      const maxSlide = 10;

      while (count < maxSlide) {
        const nr = r + dRow;
        const nc = c + dCol;
        if (
          nr < 0 ||
          nr >= currentMaze.grid.length ||
          nc < 0 ||
          nc >= currentMaze.grid[0].length ||
          currentMaze.grid[nr][nc] === 1
        ) {
          break;
        }

        r = nr;
        c = nc;
        count++;

        const hasGift = currentMaze.items.some(
          (it) => it.r === r && it.c === c && !collectedMazeRef.current.has(`${r},${c}`)
        );
        if (hasGift || (r === currentMaze.target[0] && c === currentMaze.target[1])) {
          break;
        }

        let openNeighbors = 0;
        if (currentMaze.grid[r - 1]?.[c] === 0) openNeighbors++;
        if (currentMaze.grid[r + 1]?.[c] === 0) openNeighbors++;
        if (currentMaze.grid[r]?.[c - 1] === 0) openNeighbors++;
        if (currentMaze.grid[r]?.[c + 1] === 0) openNeighbors++;
        if (openNeighbors > 2) break;
      }

      if (count > 0) {
        applyPositionOutcome(r, c);
      }
    },
    [applyPositionOutcome]
  );

  // Keyboard navigation (active only while playing, never hijacks input fields)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (gameStatusRef.current !== 'playing' || activeView !== 'play') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (['ArrowUp', 'KeyW'].includes(e.code)) {
        e.preventDefault();
        stepMove(-1, 0);
      } else if (['ArrowDown', 'KeyS'].includes(e.code)) {
        e.preventDefault();
        stepMove(1, 0);
      } else if (['ArrowLeft', 'KeyA'].includes(e.code)) {
        e.preventDefault();
        stepMove(0, -1);
      } else if (['ArrowRight', 'KeyD'].includes(e.code)) {
        e.preventDefault();
        stepMove(0, 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeView, stepMove]);

  const handleTouchStart = (e) => {
    if (!e.touches?.[0]) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
    touchMovedRef.current = false;
  };

  const handleTouchMove = (e) => {
    if (!touchStartRef.current || !e.touches?.[0] || gameStatusRef.current !== 'playing') return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    // Continuous finger-drag swiping so players can glide around corners seamlessly
    if (Math.max(absDx, absDy) >= 26) {
      if (absDx > absDy) {
        slideMove(0, dx > 0 ? 1 : -1);
      } else {
        slideMove(dy > 0 ? 1 : -1, 0);
      }
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
      touchMovedRef.current = true;
    }
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || gameStatusRef.current !== 'playing' || touchMovedRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (Math.max(absDx, absDy) > 14) {
      if (absDx > absDy) {
        slideMove(0, dx > 0 ? 1 : -1);
      } else {
        slideMove(dy > 0 ? 1 : -1, 0);
      }
    }
  };

  const startHoldMove = (dRow, dCol) => {
    if (gameStatusRef.current !== 'playing') return;
    stepMove(dRow, dCol);
    clearInterval(holdIntervalRef.current);
    holdIntervalRef.current = setInterval(() => {
      stepMove(dRow, dCol);
    }, 110);
  };

  const commitScoreSubmission = async (trimmedName, side) => {
    setIsSubmitting(true);
    setSubmitError('');
    setSaveStatusMsg('');
    try {
      const { entry, entries, teamTotals: totals, source, outcome } = await submitLeaderboardScore({
        name: trimmedName,
        side,
        score,
        mazesCleared,
        giftsCollected,
      });
      setLeaderboard(entries);
      if (totals) setTeamTotals(totals);
      setBoardSource(source);
      setLastSavedId(entry.id);
      setPendingDuplicate(null);
      if (outcome === 'updated') {
        setSaveStatusMsg(`New personal best! Updated ${entry.name}'s score to ${entry.score} pts.`);
      } else if (outcome === 'kept-higher') {
        setSaveStatusMsg(`Kept your higher score of ${entry.score} pts for ${entry.name}.`);
      } else {
        setSaveStatusMsg(`Saved ${entry.name} (${entry.score} pts) to the leaderboard!`);
      }
      setActiveView('leaderboard');
    } catch (err) {
      setSubmitError(err.message || 'Could not save score.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveScore = async (e) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setSubmitError('Please enter your name to save your score.');
      return;
    }
    if (!playerSide) {
      setSubmitError('Please select Team Groom or Team Bride.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');
    try {
      const existing = await findExistingScoreByName(trimmed);
      if (existing) {
        setPendingDuplicate({ existing, submittedName: trimmed, submittedSide: playerSide });
        setIsSubmitting(false);
        return;
      }
      await commitScoreSubmission(trimmed, playerSide);
    } catch (err) {
      setSubmitError(err.message || 'Could not check leaderboard.');
      setIsSubmitting(false);
    }
  };

  const handleConfirmSamePerson = async () => {
    if (!pendingDuplicate) return;
    await commitScoreSubmission(pendingDuplicate.submittedName, pendingDuplicate.submittedSide);
  };

  const handleChooseDifferentName = () => {
    setPendingDuplicate(null);
    setSubmitError('Please enter a different name (e.g. add an initial).');
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const cols = levelData.grid[0].length;
  const rows = levelData.grid.length;

  return (
    <div className="apple-card rounded-3xl p-4 sm:p-6 text-center max-w-lg mx-auto w-full relative overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#b89562]" />
          <h3 className="font-serif text-base font-bold text-[#1d1d1f]">
            Wedding Maze
          </h3>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="text-[#86868b] hover:text-[#1d1d1f] transition-colors p-1.5 rounded-lg"
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-red-400" />}
          </button>

          <div className="flex bg-[#f5f5f7] p-0.5 rounded-xl border border-black/[0.04] text-[11px] font-semibold">
            <button
              onClick={() => setActiveView('play')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                activeView === 'play'
                  ? 'bg-white text-[#1d1d1f] shadow-sm'
                  : 'text-[#86868b] hover:text-[#1d1d1f]'
              }`}
            >
              Play
            </button>
            <button
              onClick={() => {
                setActiveView('leaderboard');
                refreshLeaderboard();
              }}
              className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 ${
                activeView === 'leaderboard'
                  ? 'bg-white text-[#1d1d1f] shadow-sm'
                  : 'text-[#86868b] hover:text-[#1d1d1f]'
              }`}
            >
              <Trophy className="w-3 h-3 text-[#b89562]" />
              <span>Leaders</span>
            </button>
          </div>
        </div>
      </div>

      {activeView === 'leaderboard' ? (
        /* LEADERBOARD VIEW */
        <div className="space-y-3 text-left">
          <div className="flex items-center justify-between px-3 py-2 bg-[#f5f5f7] rounded-xl text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-[#1d1d1f]">
              <Crown className="w-3.5 h-3.5 text-[#b89562]" />
              <span>Leaderboard</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 text-[#86868b]" title={boardSource === 'cloud' ? 'Synced globally across guests' : 'Saved on this browser'}>
                {boardSource === 'cloud' ? (
                  <>
                    <Globe className="w-3 h-3 text-emerald-600" />
                    <span className="text-[10px]">Global</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3 h-3 text-[#b89562]" />
                    <span className="text-[10px]">This Device</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowSideScores((prev) => {
                    if (prev) setSideFilter('all');
                    return !prev;
                  });
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-semibold transition-all ${
                  showSideScores
                    ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]'
                    : 'bg-white text-[#1d1d1f] border-black/[0.08] hover:border-black/[0.16]'
                }`}
              >
                <Users className="w-3 h-3" />
                <span>{showSideScores ? 'Hide Teams' : 'By Team'}</span>
              </button>
            </div>
          </div>

          {saveStatusMsg && (
            <div className="px-3 py-2 rounded-xl bg-[#b89562]/12 border border-[#b89562]/30 text-[11px] font-medium text-[#1d1d1f]">
              {saveStatusMsg}
            </div>
          )}

          {/* Optional Team Standings Breakdown (Hidden until "By Team" is pressed) */}
          {showSideScores && (
            <div className="p-3 rounded-2xl bg-[#f5f5f7]/80 border border-black/[0.05] space-y-2.5 animate-fade-in-up">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSideFilter((prev) => (prev === 'groom' ? 'all' : 'groom'))}
                  className={`px-3 py-2 rounded-xl border text-left transition-all ${
                    sideFilter === 'groom'
                      ? 'bg-white border-[#1d1d1f] shadow-sm'
                      : 'bg-white/80 border-black/[0.05] hover:bg-white'
                  }`}
                >
                  <p className="text-[10px] font-semibold text-[#86868b] uppercase tracking-wider">
                    Team Groom
                  </p>
                  <p className="text-base font-bold text-[#1d1d1f] tabular-nums mt-0.5">
                    {teamTotals.groom} <span className="text-[10px] font-medium text-[#86868b]">pts</span>
                  </p>
                  <p className="text-[10px] text-[#86868b]">
                    {teamTotals.groomPlayers} {teamTotals.groomPlayers === 1 ? 'player' : 'players'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSideFilter((prev) => (prev === 'bride' ? 'all' : 'bride'))}
                  className={`px-3 py-2 rounded-xl border text-left transition-all ${
                    sideFilter === 'bride'
                      ? 'bg-white border-[#1d1d1f] shadow-sm'
                      : 'bg-white/80 border-black/[0.05] hover:bg-white'
                  }`}
                >
                  <p className="text-[10px] font-semibold text-[#86868b] uppercase tracking-wider">
                    Team Bride
                  </p>
                  <p className="text-base font-bold text-[#1d1d1f] tabular-nums mt-0.5">
                    {teamTotals.bride} <span className="text-[10px] font-medium text-[#86868b]">pts</span>
                  </p>
                  <p className="text-[10px] text-[#86868b]">
                    {teamTotals.bridePlayers} {teamTotals.bridePlayers === 1 ? 'player' : 'players'}
                  </p>
                </button>
              </div>

              <div className="flex gap-1 p-1 bg-white/80 rounded-xl border border-black/[0.04] text-[11px] font-semibold">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'groom', label: 'Team Groom' },
                  { id: 'bride', label: 'Team Bride' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSideFilter(tab.id)}
                    className={`flex-1 py-1 px-2 rounded-lg transition-all ${
                      sideFilter === tab.id
                        ? 'bg-[#1d1d1f] text-white shadow-sm'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const visibleEntries = (
              sideFilter === 'all'
                ? leaderboard
                : leaderboard.filter((entry) => entry.side === sideFilter)
            ).slice(0, 30);

            return (
              <div className={`${showSideScores ? 'max-h-[240px]' : 'max-h-[320px]'} overflow-y-auto space-y-1.5 pr-0.5`}>
                {isLoadingBoard ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#86868b]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#b89562]" />
                    <span>Loading leaderboard...</span>
                  </div>
                ) : visibleEntries.length === 0 ? (
                  <div className="py-10 px-4 text-center bg-[#f5f5f7]/60 rounded-2xl border border-black/[0.04]">
                    <Trophy className="w-7 h-7 text-[#b89562]/70 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-[#1d1d1f]">
                      {sideFilter === 'bride'
                        ? 'No Team Bride scores yet'
                        : sideFilter === 'groom'
                        ? 'No Team Groom scores yet'
                        : 'No scores yet'}
                    </p>
                    <p className="text-[11px] text-[#86868b] mt-0.5">
                      Be the first to set a 60-second record!
                    </p>
                  </div>
                ) : (
                  visibleEntries.map((entry, idx) => {
                    const isHighlight = lastSavedId && entry.id === lastSavedId;
                    const rankBadge =
                      idx === 0
                        ? 'bg-amber-100 text-amber-700 border-amber-200'
                        : idx === 1
                        ? 'bg-slate-100 text-slate-700 border-slate-200'
                        : idx === 2
                        ? 'bg-orange-100 text-orange-700 border-orange-200'
                        : 'bg-[#f5f5f7] text-[#86868b] border-black/[0.04]';

                    return (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl border transition-all ${
                          isHighlight
                            ? 'bg-[#b89562]/15 border-[#b89562]/40'
                            : 'bg-white border-black/[0.05]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center border shrink-0 ${rankBadge}`}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#1d1d1f] truncate">
                              {entry.name}
                            </p>
                            <p className="text-[10px] text-[#86868b]">
                              {entry.mazesCleared} {entry.mazesCleared === 1 ? 'maze' : 'mazes'} • {entry.giftsCollected} gifts
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2">
                          <span className="text-sm font-bold text-[#b89562] tabular-nums">
                            {entry.score}
                          </span>
                          <span className="text-[10px] text-[#86868b] ml-0.5">pts</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })()}

          <div className="pt-1 flex items-center justify-center gap-2">
            <button
              onClick={startRush}
              className="apple-pill-btn px-5 py-2.5 text-xs flex items-center gap-1.5 shadow-apple-pill"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play Wedding Maze</span>
            </button>
          </div>
        </div>
      ) : (
        /* PLAY VIEW */
        <>
          {/* Live Score & Timer Bar */}
          <div className="flex items-center justify-between px-3.5 py-2 bg-[#f5f5f7] rounded-xl mb-3 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <Timer className={`w-3.5 h-3.5 ${timeLeft <= 10 && gameStatus === 'playing' ? 'text-red-500 animate-pulse' : 'text-[#b89562]'}`} />
              <span className={`font-bold tabular-nums ${timeLeft <= 10 && gameStatus === 'playing' ? 'text-red-600' : 'text-[#1d1d1f]'}`}>
                {timeLeft}s
              </span>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[#86868b]">Score:</span>
              <span className="text-[#b89562] font-bold tabular-nums">{score}</span>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[#86868b]">Maze:</span>
              <span className="text-[#1d1d1f] font-bold tabular-nums">#{mazesCleared + 1}</span>
            </div>
          </div>

          {/* MAZE BOARD CONTAINER */}
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="relative mx-auto max-w-[350px] aspect-square bg-[#fbfbfd] p-1.5 rounded-2xl shadow-apple-card border border-black/[0.08] select-none touch-none overflow-hidden"
          >
            <div className="relative w-full h-full">
              {/* Maze Grid */}
              <div
                className="grid w-full h-full"
                style={{
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                }}
              >
                {levelData.grid.map((rowArr, r) =>
                  rowArr.map((cell, c) => {
                    const isWall = cell === 1;
                    const isTarget = levelData.target[0] === r && levelData.target[1] === c;
                    const hasGift = levelData.items.find(
                      (it) => it.r === r && it.c === c && !collectedInMaze.has(`${r},${c}`)
                    );
                    const isVisited = visitedTiles.has(`${r},${c}`);

                    return (
                      <div
                        key={`${r}-${c}`}
                        className={`relative flex items-center justify-center box-border ${
                          isWall
                            ? 'bg-[#1d1d1f]'
                            : isVisited
                            ? 'bg-[#f6ebd8]/55'
                            : 'bg-white'
                        }`}
                      >
                        {isTarget && (
                          <div className="flex items-center justify-center w-full h-full animate-pulse z-0">
                            <span className="text-[12px] sm:text-sm filter drop-shadow leading-none">👰</span>
                          </div>
                        )}

                        {hasGift && !isTarget && (
                          <span className="text-[9px] sm:text-[11px] animate-bounce select-none leading-none">
                            {hasGift.icon}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Arif Avatar */}
              <div
                className="absolute pointer-events-none flex items-center justify-center z-10 will-change-transform"
                style={{
                  left: `${(playerPos[1] / cols) * 100}%`,
                  top: `${(playerPos[0] / rows) * 100}%`,
                  width: `${(1 / cols) * 100}%`,
                  height: `${(1 / rows) * 100}%`,
                  transition: 'top 0.1s cubic-bezier(0.2, 0.9, 0.4, 1), left 0.1s cubic-bezier(0.2, 0.9, 0.4, 1)',
                }}
              >
                <div className="w-[82%] h-[82%] rounded-full bg-[#b89562] flex items-center justify-center shadow-md ring-1 ring-white/95">
                  <span className="text-[9px] sm:text-[11px] leading-none select-none flex items-center justify-center">🤵</span>
                </div>
              </div>
            </div>

            {/* Brief Points Toast */}
            {flashMsg && gameStatus === 'playing' && (
              <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#1d1d1f]/90 text-white text-[11px] font-bold shadow-lg whitespace-nowrap animate-fade-in-up">
                {flashMsg}
              </div>
            )}

            {/* Idle / Start Overlay */}
            {gameStatus === 'idle' && (
              <div className="absolute inset-0 bg-white/92 backdrop-blur-md rounded-2xl flex flex-col items-center justify-center p-5 z-20 animate-fade-in-up">
                <div className="flex items-center gap-1 text-2xl mb-2">
                  <span>🤵</span>
                  <Heart className="w-5 h-5 text-[#b89562] fill-current mx-1" />
                  <span>👰</span>
                </div>
                <h4 className="font-serif text-xl text-[#1d1d1f] font-bold mb-1">
                  Wedding Maze
                </h4>
                <p className="text-xs text-[#6e6e73] mb-4 max-w-[250px] leading-relaxed">
                  Clear as many random mazes as you can in 60 seconds!
                  <span className="block mt-1.5 text-[11px] text-[#86868b]">
                    Gifts <strong className="text-[#1d1d1f]">+{GIFT_POINTS} pts</strong> • Maze Cleared <strong className="text-[#1d1d1f]">+{MAZE_BASE_POINTS}+ pts</strong>
                  </span>
                </p>
                <button
                  onClick={startRush}
                  className="apple-pill-btn px-6 py-2.5 text-xs flex items-center gap-2 shadow-apple-pill"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start 60s Game</span>
                </button>
              </div>
            )}

            {/* Game Over & Name Submission Overlay */}
            {gameStatus === 'gameover' && (
              <div className="absolute inset-0 bg-white/95 backdrop-blur-md rounded-2xl flex flex-col items-center justify-center p-4 z-20 animate-fade-in-up">
                <Trophy className="w-7 h-7 text-[#b89562] mb-1" />
                <h4 className="font-serif text-xl text-[#1d1d1f] font-bold">
                  Time&apos;s Up!
                </h4>
                <p className="text-2xl font-bold text-[#b89562] tabular-nums mt-0.5">
                  {score} pts
                </p>
                <p className="text-[11px] text-[#6e6e73] mb-3">
                  {mazesCleared} {mazesCleared === 1 ? 'maze' : 'mazes'} cleared • {giftsCollected} gifts collected
                </p>

                {pendingDuplicate ? (
                  <div className="w-full max-w-[260px] space-y-2.5 bg-[#f5f5f7] p-3.5 rounded-2xl border border-black/[0.06]">
                    <p className="text-xs font-semibold text-[#1d1d1f] leading-snug">
                      &ldquo;{pendingDuplicate.existing.name}&rdquo; already has{' '}
                      <span className="text-[#b89562]">{pendingDuplicate.existing.score} pts</span>.
                    </p>
                    <p className="text-[11px] text-[#6e6e73]">
                      Are you the same person?
                    </p>
                    <div className="flex flex-col gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={handleConfirmSamePerson}
                        disabled={isSubmitting}
                        className="w-full apple-pill-btn py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {isSubmitting ? 'Merging...' : 'Yes, merge my score'}
                      </button>
                      <button
                        type="button"
                        onClick={handleChooseDifferentName}
                        disabled={isSubmitting}
                        className="w-full apple-secondary-btn py-2 text-xs"
                      >
                        No, change my name
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSaveScore} className="w-full max-w-[240px] space-y-2">
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={playerName}
                      onChange={(e) => {
                        setPlayerName(e.target.value);
                        if (submitError) setSubmitError('');
                      }}
                      placeholder="Enter your name"
                      maxLength={24}
                      className="w-full px-3.5 py-2 rounded-xl bg-[#f5f5f7] border border-black/[0.08] text-xs text-[#1d1d1f] placeholder:text-[#86868b] focus:outline-none focus:border-[#b89562]"
                    />

                    <select
                      value={playerSide}
                      onChange={(e) => {
                        setPlayerSide(e.target.value);
                        if (submitError) setSubmitError('');
                      }}
                      className={`w-full px-3.5 py-2 rounded-xl bg-[#f5f5f7] border border-black/[0.08] text-xs focus:outline-none focus:border-[#b89562] ${
                        playerSide ? 'text-[#1d1d1f]' : 'text-[#86868b]'
                      }`}
                      aria-label="Select Team"
                    >
                      <option value="" disabled>
                        Select team...
                      </option>
                      <option value="groom">Team Groom (Arif)</option>
                      <option value="bride">Team Bride (Jahana)</option>
                    </select>

                    {submitError && (
                      <p className="text-[10px] text-red-500 font-medium">{submitError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full apple-pill-btn py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Checking...</span>
                        </>
                      ) : (
                        <span>Save to Leaderboard</span>
                      )}
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  onClick={startRush}
                  className="mt-2.5 text-[11px] font-semibold text-[#86868b] hover:text-[#1d1d1f] flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Play Again</span>
                </button>
              </div>
            )}
          </div>

          {/* CONTROLS: Swipe-only on phones/touchscreens; D-Pad + keyboard on desktop */}
          {isPhoneOrTouch ? (
            <p className="text-[11px] font-medium text-[#86868b] mt-3">
              Swipe anywhere on the maze to glide
            </p>
          ) : (
            <div className="mt-3.5 max-w-[200px] mx-auto">
              <div className="grid grid-cols-3 gap-1.5 items-center justify-center">
                <div />
                <button
                  onPointerDown={() => startHoldMove(-1, 0)}
                  onPointerUp={stopHoldMove}
                  onPointerLeave={stopHoldMove}
                  className="w-11 h-10 mx-auto rounded-xl bg-white border border-black/[0.08] active:bg-[#e8e8ed] active:scale-95 flex items-center justify-center text-[#1d1d1f] shadow-sm transition-all"
                  aria-label="Move Up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div />

                <button
                  onPointerDown={() => startHoldMove(0, -1)}
                  onPointerUp={stopHoldMove}
                  onPointerLeave={stopHoldMove}
                  className="w-11 h-10 mx-auto rounded-xl bg-white border border-black/[0.08] active:bg-[#e8e8ed] active:scale-95 flex items-center justify-center text-[#1d1d1f] shadow-sm transition-all"
                  aria-label="Move Left"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <button
                  onPointerDown={() => startHoldMove(1, 0)}
                  onPointerUp={stopHoldMove}
                  onPointerLeave={stopHoldMove}
                  className="w-11 h-10 mx-auto rounded-xl bg-white border border-black/[0.08] active:bg-[#e8e8ed] active:scale-95 flex items-center justify-center text-[#1d1d1f] shadow-sm transition-all"
                  aria-label="Move Down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>

                <button
                  onPointerDown={() => startHoldMove(0, 1)}
                  onPointerUp={stopHoldMove}
                  onPointerLeave={stopHoldMove}
                  className="w-11 h-10 mx-auto rounded-xl bg-white border border-black/[0.08] active:bg-[#e8e8ed] active:scale-95 flex items-center justify-center text-[#1d1d1f] shadow-sm transition-all"
                  aria-label="Move Right"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[10px] text-[#86868b] mt-1.5">
                Use Arrow keys, WASD, or arrows
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
