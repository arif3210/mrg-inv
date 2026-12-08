import React, { useState, useRef, Suspense, lazy } from 'react';
import {
  Calendar,
  MapPin,
  Clock,
  Sparkles,
  Trophy,
  X,
  Share2,
  Navigation,
  CheckCircle,
  CalendarPlus
} from 'lucide-react';
import SparklePhysicsCanvas from './components/SparklePhysicsCanvas';
import MusicPlayer from './components/MusicPlayer';
import CountdownTimer from './components/CountdownTimer';
import PhysicsCard from './components/PhysicsCard';

// Lazy load heavy/secondary overlays so initial site load remains crisp
const FindJahanaGame = lazy(() => import('./components/FindJahanaGame'));
const LimboEasterEgg = lazy(() => import('./components/LimboEasterEgg'));

const INVITATION_VENUES = {
  groom: {
    venueName: 'Al Fitra Auditorium',
    venueArea: 'East Kizhakkoth, Kozhikode, Kerala',
    venueNotePrefix: 'Incorporated with Kids Park (Listed on Maps as ',
    venueNoteHighlight: 'Kids Park - Al Fitrah',
    venueNoteSuffix: ')',
    mapsUrl: 'https://maps.app.goo.gl/wSeTrpgu4vWvdrwn9',
    mapsButtonLabel: 'Open Location in Google Maps (Kids Park - Al Fitrah)',
    footerVenue: 'December 24, 2026 • Al Fitra Auditorium, East Kizhakkoth',
    primaryEventLabel: 'Wedding Reception:',
    primaryEventTime: '12:30 AM',
    lunchTime: '12:30 PM',
    ceremonyLabel: 'Reception Ceremony',
    calendarDetails:
      'Wedding Reception of Arif & Jahana at Al Fitra Auditorium (Kids Park), East Kizhakkoth, Kozhikode',
    calendarLocation: 'Kids Park - Al Fitrah, East Kizhakkoth, Kerala',
    shareText:
      'Join us in celebrating the wedding of Arif & Jahana on December 24, 2026 at Al Fitra Auditorium, East Kizhakkoth.',
  },
  bride: {
    venueName: 'Udayagiri Convention Centre',
    venueArea: 'Fatima Junction, Mukkam, Kozhikode, Kerala',
    venueNotePrefix: null,
    venueNoteHighlight: null,
    venueNoteSuffix: null,
    mapsUrl: 'https://maps.app.goo.gl/Rh1L99WsXtgTFzu3A',
    mapsButtonLabel: 'Open Udayagiri Convention Centre in Google Maps',
    footerVenue: 'December 24, 2026 • Udayagiri Convention Centre, Mukkam',
    primaryEventLabel: 'Nikah Ceremony:',
    primaryEventTime: '10:30 AM',
    lunchTime: '12:00 PM',
    ceremonyLabel: 'Nikah Ceremony',
    calendarDetails:
      'Nikah Ceremony of Arif & Jahana at Udayagiri Convention Centre, Fatima Junction, Mukkam, Kozhikode',
    calendarLocation: 'Udayagiri Convention Centre, Fatima Junction, Mukkam, Kozhikode, Kerala',
    shareText:
      'Join us in celebrating the Nikah of Arif & Jahana on December 24, 2026 at Udayagiri Convention Centre, Fatima Junction, Mukkam.',
  },
};

function getInvitationSideFromUrl() {
  if (typeof window === 'undefined') return 'groom';
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  if (path === '/b' || path === '/bride' || path === '/brideside' || params.get('side') === 'bride') {
    return 'bride';
  }
  return 'groom';
}

export default function App() {
  const inviteSide = getInvitationSideFromUrl();
  const venue = INVITATION_VENUES[inviteSide];

  const [chaosMode, setChaosMode] = useState(false);
  const [showArabicNames, setShowArabicNames] = useState(false);
  const [isReachJahanaOpen, setIsReachJahanaOpen] = useState(false);
  const [isEasterEggOpen, setIsEasterEggOpen] = useState(false);

  // Secret circle gesture (Easter egg) + swipe/double-tap (Arabic names) on couple's names
  const namesRef = useRef(null);
  const strokeRef = useRef({
    isDrawing: false,
    cx: 0,
    cy: 0,
    startX: 0,
    startY: 0,
    accumulatedAngle: 0,
    lastAngle: 0,
    maxDist: 0,
  });
  const tapCountRef = useRef(0);
  const lastNameTapRef = useRef(0);

  const handlePointerDown = (e) => {
    if (!namesRef.current) return;

    // Mobile-friendly double-tap detection (ignore taps on the & Easter egg trigger)
    if (!e.target?.dataset?.ampersand) {
      const now = Date.now();
      if (now - lastNameTapRef.current < 320) {
        lastNameTapRef.current = 0;
        setShowArabicNames((prev) => !prev);
      } else {
        lastNameTapRef.current = now;
      }
    }

    const rect = namesRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const x = e.clientX;
    const y = e.clientY;
    const angle = Math.atan2(y - cy, x - cx);

    strokeRef.current = {
      isDrawing: true,
      cx,
      cy,
      startX: x,
      startY: y,
      accumulatedAngle: 0,
      lastAngle: angle,
      maxDist: Math.hypot(x - cx, y - cy),
    };
  };

  const handlePointerMove = (e) => {
    const stroke = strokeRef.current;
    if (!stroke.isDrawing) return;

    const x = e.clientX;
    const y = e.clientY;
    const dx = x - stroke.cx;
    const dy = y - stroke.cy;
    const dist = Math.hypot(dx, dy);

    stroke.maxDist = Math.max(stroke.maxDist, dist);

    const currentAngle = Math.atan2(dy, dx);
    let delta = currentAngle - stroke.lastAngle;

    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;

    stroke.accumulatedAngle += delta;
    stroke.lastAngle = currentAngle;

    // A circle completed around names (>= 300 degrees and stroke dist > 25px)
    if (Math.abs(stroke.accumulatedAngle) >= Math.PI * 1.65 && stroke.maxDist > 25) {
      stroke.isDrawing = false;
      setIsEasterEggOpen(true);
    }
  };

  const handlePointerUp = (e) => {
    const stroke = strokeRef.current;
    if (stroke.isDrawing && e?.clientX !== undefined) {
      const swipeDx = e.clientX - stroke.startX;
      const swipeDy = e.clientY - stroke.startY;
      // Straight horizontal swipe across the names toggles Arabic script
      if (
        Math.abs(swipeDx) >= 45 &&
        Math.abs(swipeDy) <= 45 &&
        Math.abs(stroke.accumulatedAngle) < Math.PI * 1.1
      ) {
        setShowArabicNames((prev) => !prev);
      }
    }
    stroke.isDrawing = false;
  };

  const handleAmpersandClick = () => {
    tapCountRef.current++;
    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      setIsEasterEggOpen(true);
    }
    setTimeout(() => {
      tapCountRef.current = 0;
    }, 1200);
  };

  const venueGoogleMapsUrl = venue.mapsUrl;

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Arif & Jahana Wedding',
          text: venue.shareText,
          url: window.location.href,
        });
      } catch (err) {}
    } else {
      navigator.clipboard.writeText(window.location.href);
      alert('Invitation link copied to clipboard!');
    }
  };

  const handleAddToCalendar = () => {
    const title = encodeURIComponent('Arif & Jahana Wedding');
    const details = encodeURIComponent(venue.calendarDetails);
    const location = encodeURIComponent(venue.calendarLocation);
    const googleCalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=20261224T050000Z/20261224T110000Z&details=${details}&location=${location}`;
    window.open(googleCalUrl, '_blank');
  };

  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] relative selection:bg-[#1d1d1f] selection:text-white font-sans pb-24 overflow-x-hidden">
      {/* Sinking Sand Crystals in Water Particle Canvas */}
      <SparklePhysicsCanvas chaosMode={chaosMode} setChaosMode={setChaosMode} />

      {/* Floating Dynamic Music Player */}
      <MusicPlayer audioSrc="/music.mp3" />

      {/* Main Container */}
      <main className="max-w-xl mx-auto px-4 pt-12 sm:pt-16 space-y-8 relative z-20">
        
        {/* HERO SECTION */}
        <PhysicsCard chaosMode={chaosMode} id="hero">
          <section className="apple-card rounded-[32px] p-7 sm:p-11 text-center relative group">
            
            {/* Header & Bismillah */}
            <div className="space-y-3 mb-7">
              <div className="font-arabic text-2xl sm:text-[28px] text-[#1d1d1f] font-normal pt-1 leading-relaxed">
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </div>

              <p className="font-cormorant italic text-base sm:text-lg text-[#6e6e73] max-w-sm mx-auto leading-relaxed">
                &ldquo;And He has put between you affection and mercy&rdquo;
                <span className="block font-sans text-[11px] not-italic text-[#86868b] mt-1 tracking-[0.14em] uppercase font-medium">
                  Surah Ar-Rum 30:21
                </span>
              </p>
            </div>

            {/* Couple Names in Luxury Italian Typography (Swipe or double-click for Arabic, draw circle for easter egg) */}
            <div
              ref={namesRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => { strokeRef.current.isDrawing = false; }}
              className="my-8 sm:my-9 space-y-2.5 select-none touch-none cursor-pointer"
            >
              <h1
                dir={showArabicNames ? 'rtl' : 'ltr'}
                lang={showArabicNames ? 'ar' : 'en'}
                className={`${
                  showArabicNames
                    ? 'font-arabic text-5xl sm:text-6xl leading-tight'
                    : 'font-luxury text-6xl sm:text-7xl tracking-[0.04em] leading-none'
                } font-normal text-[#1d1d1f] pointer-events-none transition-opacity duration-300`}
              >
                {showArabicNames ? 'عارف' : 'Arif'}
              </h1>
              
              <div className="flex items-center justify-center gap-3 my-2 text-[#b89562]">
                <span className="h-[1px] w-12 bg-black/[0.08]" />
                <span
                  data-ampersand="true"
                  onClick={handleAmpersandClick}
                  className={`${
                    showArabicNames ? 'font-arabic text-2xl sm:text-3xl' : 'font-cormorant italic text-2xl sm:text-3xl'
                  } text-[#b89562] select-none hover:scale-110 active:scale-95 transition-transform`}
                >
                  {showArabicNames ? 'و' : '&'}
                </span>
                <span className="h-[1px] w-12 bg-black/[0.08]" />
              </div>

              <h1
                dir={showArabicNames ? 'rtl' : 'ltr'}
                lang={showArabicNames ? 'ar' : 'en'}
                className={`${
                  showArabicNames
                    ? 'font-arabic text-5xl sm:text-6xl leading-tight'
                    : 'font-luxury text-6xl sm:text-7xl tracking-[0.04em] leading-none'
                } font-normal text-[#1d1d1f] pointer-events-none transition-opacity duration-300`}
              >
                {showArabicNames ? 'جهانة' : 'Jahana'}
              </h1>
            </div>

            <p className="font-cormorant italic text-base sm:text-lg text-[#6e6e73] max-w-sm mx-auto leading-relaxed">
              Together with their families, request the honour of your presence &amp; prayers
            </p>

            {/* Wedding Date Pill */}
            <div className="inline-flex items-center gap-2 mt-6 px-5 py-2.5 rounded-full bg-[#f5f5f7] border border-black/[0.04]">
              <Calendar className="w-3.5 h-3.5 text-[#b89562]" />
              <span className="font-sans text-xs sm:text-sm font-semibold text-[#1d1d1f] tracking-wide">
                December 24, 2026
              </span>
            </div>

            {/* Live Countdown */}
            <CountdownTimer targetDate="2026-12-24T10:30:00+05:30" />

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                onClick={handleAddToCalendar}
                className="apple-pill-btn px-6 py-3 text-xs tracking-wide flex items-center gap-2 shadow-apple-pill"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Save Date</span>
              </button>

              <button
                onClick={handleShare}
                className="apple-secondary-btn px-5 py-3 text-xs tracking-wide flex items-center gap-2"
              >
                <Share2 className="w-3.5 h-3.5 text-[#6e6e73]" />
                <span>Share Invite</span>
              </button>
            </div>
          </section>
        </PhysicsCard>

        {/* VENUE & SCHEDULE */}
        <PhysicsCard chaosMode={chaosMode} id="venue">
          <section className="apple-card rounded-[32px] p-7 sm:p-9 space-y-6">
            <div className="text-center space-y-1">
              <span className="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider">
                Location & Schedule
              </span>
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1d1d1f] tracking-tight">
                Where & When
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Venue Card */}
              <div className="bg-[#f5f5f7]/70 rounded-2xl p-5 border border-black/[0.04] space-y-3 transition-transform duration-300 hover:scale-[1.02]">
                <div className="w-8 h-8 rounded-xl bg-white flex items-center justify-center shadow-sm border border-black/[0.04]">
                  <MapPin className="w-4 h-4 text-[#b89562]" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-sm text-[#1d1d1f]">
                    {venue.venueName}
                  </h3>
                  <p className="text-xs text-[#6e6e73] mt-1 leading-relaxed">
                    {venue.venueArea}
                  </p>
                  {venue.venueNotePrefix && (
                    <p className="text-[11px] text-[#86868b] mt-1 leading-normal">
                      {venue.venueNotePrefix}
                      <span className="font-medium text-[#1d1d1f]">{venue.venueNoteHighlight}</span>
                      {venue.venueNoteSuffix}
                    </p>
                  )}
                </div>
                <a
                  href={venueGoogleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f] hover:text-[#b89562] pt-1 group"
                >
                  <Navigation className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  <span>Get Directions</span>
                </a>
              </div>

              {/* Timing Card */}
              <div className="bg-[#f5f5f7]/70 rounded-2xl p-5 border border-black/[0.04] space-y-3 transition-transform duration-300 hover:scale-[1.02]">
                <div className="w-8 h-8 rounded-xl bg-white flex items-center justify-center shadow-sm border border-black/[0.04]">
                  <Clock className="w-4 h-4 text-[#b89562]" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-sm text-[#1d1d1f]">
                    Thursday, Dec 24
                  </h3>
                  <div className="text-xs text-[#6e6e73] mt-1.5 space-y-1">
                    <p className="flex justify-between">
                      <span>{venue.primaryEventLabel}</span>
                      <strong className="text-[#1d1d1f]">{venue.primaryEventTime}</strong>
                    </p>
                    <p className="flex justify-between">
                      <span>Traditional Lunch:</span>
                      <strong className="text-[#1d1d1f]">{venue.lunchTime}</strong>
                    </p>
                  </div>
                </div>
                <div className="text-[11px] text-[#86868b] pt-1 flex items-center gap-1">
                  <CheckCircle className="w-3.5 h-3.5 text-[#b89562]" />
                  <span>{venue.ceremonyLabel}</span>
                </div>
              </div>
            </div>

            {/* Direct Map Callout */}
            <div className="text-center pt-1">
              <a
                href={venueGoogleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full block py-3 rounded-2xl bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] text-xs font-semibold tracking-wide transition-colors border border-black/[0.04]"
              >
                {venue.mapsButtonLabel}
              </a>
            </div>
          </section>
        </PhysicsCard>

        {/* MINIMAL FOOTER */}
        <footer className="text-center space-y-2 pt-8 pb-10 text-[#86868b] text-xs">
          <div className="flex items-center justify-center gap-2 text-[#b89562]">
            <span className="h-[1px] w-6 bg-black/[0.08]" />
            <Sparkles className="w-3 h-3" />
            <span className="h-[1px] w-6 bg-black/[0.08]" />
          </div>
          <p className="font-luxury text-xl text-[#1d1d1f] font-normal tracking-wide">
            Arif & Jahana
          </p>
          <p className="text-[11px] text-[#86868b]">
            {venue.footerVenue}
          </p>
          <p className="text-[10px] text-[#86868b]/70">
            A celebration of love, barakah, and togetherness
          </p>

          <div className="pt-3">
            <button
              onClick={() => setIsReachJahanaOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/80 hover:bg-white border border-black/[0.06] text-[11px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] shadow-sm transition-all"
            >
              <Trophy className="w-3 h-3 text-[#b89562]" />
              <span>Play Wedding Maze</span>
            </button>
          </div>
        </footer>
      </main>

      {/* Wedding Maze Mini-Game Modal (Launched from footer) */}
      {isReachJahanaOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setIsReachJahanaOpen(false)}
        >
          <div
            className="relative w-full max-w-lg my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                onClick={() => setIsReachJahanaOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/95 text-[#1d1d1f] text-xs font-semibold shadow-md border border-black/[0.08] hover:bg-white transition-colors"
                aria-label="Close Wedding Maze"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
            <Suspense
              fallback={
                <div className="apple-card rounded-3xl p-8 text-center text-xs text-[#86868b]">
                  Loading Wedding Maze...
                </div>
              }
            >
              <FindJahanaGame />
            </Suspense>
          </div>
        </div>
      )}

      {/* Secret Limbo Easter Egg Overlay (Lazy-loaded, 0kb impact on initial page load) */}
      <Suspense fallback={null}>
        {isEasterEggOpen && (
          <LimboEasterEgg
            isOpen={isEasterEggOpen}
            onClose={() => setIsEasterEggOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}
