import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Music, AlertCircle, Loader2 } from 'lucide-react';

const DEFAULT_VOLUME = 0.28; // Comfortable ambient volume (28%)

export default function MusicPlayer({ audioSrc = '/music.mp3', theme = 'groom' }) {
  const isBride = theme === 'bride';
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const audioRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let isCancelled = false;
    let autoplayAttempted = false;
    let cleanupInteraction = () => {};

    setIsLoading(true);
    setLoadError(false);
    setErrorMessage('');

    audio.src = audioSrc;
    audio.volume = DEFAULT_VOLUME;
    audio.load();

    const attachFirstGesturePlay = () => {
      cleanupInteraction();
      const startOnInteraction = (e) => {
        if (isCancelled) return;
        // Let the MusicPlayer pill's own button handle clicks directly without double-toggling
        if (containerRef.current?.contains(e.target)) return;
        audio.volume = DEFAULT_VOLUME;
        audio
          .play()
          .then(() => {
            if (!isCancelled) setIsPlaying(true);
            cleanupInteraction();
          })
          .catch(() => {});
      };

      const events = ['pointerdown', 'touchend', 'click', 'keydown'];
      events.forEach((evt) => window.addEventListener(evt, startOnInteraction, { passive: true }));

      cleanupInteraction = () => {
        events.forEach((evt) => window.removeEventListener(evt, startOnInteraction));
      };
    };

    const attemptAutoplay = () => {
      if (isCancelled || autoplayAttempted) return;
      autoplayAttempted = true;
      setIsLoading(false);
      setLoadError(false);

      audio.volume = DEFAULT_VOLUME;
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (!isCancelled) setIsPlaying(true);
          })
          .catch(() => {
            if (!isCancelled) {
              setIsPlaying(false);
              attachFirstGesturePlay();
            }
          });
      }
    };

    const handleError = () => {
      if (isCancelled) return;
      setIsLoading(false);
      setLoadError(true);
      setErrorMessage("Place 'music.mp3' in /public folder");
      setIsPlaying(false);
    };

    const handleEnded = () => {
      if (isCancelled || !audio) return;
      audio.currentTime = 0;
      audio.play().catch(() => {});
    };

    if (audio.readyState >= 2) {
      attemptAutoplay();
    }

    audio.addEventListener('canplay', attemptAutoplay, { once: true });
    audio.addEventListener('canplaythrough', attemptAutoplay, { once: true });
    audio.addEventListener('error', handleError);
    audio.addEventListener('ended', handleEnded);

    return () => {
      isCancelled = true;
      cleanupInteraction();
      audio.removeEventListener('canplay', attemptAutoplay);
      audio.removeEventListener('canplaythrough', attemptAutoplay);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [audioSrc]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      try {
        audio.pause();
        setIsPlaying(false);
      } catch {}
    } else {
      try {
        audio.volume = DEFAULT_VOLUME;
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          await playPromise;
          setIsPlaying(true);
          setLoadError(false);
        }
      } catch {
        setIsPlaying(false);
        if (audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || audio.error) {
          setLoadError(true);
          setErrorMessage("Add 'music.mp3' to /public");
        }
      }
    }
  };

  const toggleMute = (e) => {
    e.stopPropagation();
    if (!audioRef.current) return;
    audioRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  return (
    <div ref={containerRef} className="fixed top-5 right-4 z-50">
      <audio ref={audioRef} autoPlay preload="auto" loop playsInline />

      <div className="relative group">
        <div
          className={`flex items-center gap-2 px-3.5 py-2 rounded-full transition-all duration-300 shadow-apple-pill border ${
            isPlaying
              ? isBride
                ? 'bg-[#2b6cb0] text-white border-transparent'
                : 'bg-[#1d1d1f] text-white border-transparent'
              : isBride
              ? 'bg-white/90 backdrop-blur-md text-[#162b42] border-[#7bb5e6]/35 hover:border-[#4a8ec8]/60'
              : 'bg-white/90 backdrop-blur-md text-[#1d1d1f] border-black/[0.08] hover:border-black/[0.18]'
          }`}
        >
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause music' : 'Play music'}
            className="flex items-center gap-2.5 focus:outline-none"
          >
            {/* Animated Equalizer, Spinner or Music Note */}
            <div className="relative flex items-center justify-center w-4 h-4">
              {isLoading ? (
                <Loader2
                  className={`w-3.5 h-3.5 animate-spin ${
                    isBride ? 'text-[#4a8ec8]' : 'text-[#b89562]'
                  }`}
                />
              ) : isPlaying ? (
                <div className="flex items-end gap-0.5 h-3">
                  <span className="w-0.5 bg-white animate-[pulse_0.6s_ease-in-out_infinite] h-full" />
                  <span className="w-0.5 bg-white/70 animate-[pulse_0.4s_ease-in-out_infinite_0.2s] h-2/3" />
                  <span className="w-0.5 bg-white animate-[pulse_0.8s_ease-in-out_infinite_0.4s] h-4/5" />
                </div>
              ) : (
                <Music className={`w-3.5 h-3.5 ${isBride ? 'text-[#2b6cb0]' : 'text-[#1d1d1f]'}`} />
              )}
            </div>

            <span className="text-xs font-medium tracking-tight">
              {isLoading
                ? 'Loading MP3...'
                : isPlaying
                ? 'Pause Music'
                : 'Play Music'}
            </span>
          </button>

          {isPlaying && (
            <button
              type="button"
              onClick={toggleMute}
              className="p-0.5 hover:opacity-80 transition-opacity ml-0.5"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-white" />}
            </button>
          )}
        </div>

        {loadError && (
          <div className="absolute top-12 right-0 w-60 p-3 rounded-2xl bg-white border border-black/[0.08] text-xs text-[#1d1d1f] shadow-apple-card-hover backdrop-blur-md">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-[11px] text-[#6e6e73]">
                <strong className="text-[#1d1d1f] block">Music Ready:</strong>
                {errorMessage}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
