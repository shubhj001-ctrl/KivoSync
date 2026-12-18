import React from 'react';
import { ArrowLeft, Mail, ShieldCheck, FileText, Info, Sun, Moon, ExternalLink } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import { getPublicContactEmail } from '../utils/adsense';
import { AdSenseSlot } from './AdSenseSlot';
import { KivoMonogram } from './KivoMonogram';

export type PublicPagePath = '/' | '/about' | '/privacy' | '/terms' | '/contact';

interface LegalPagesProps {
  page: Exclude<PublicPagePath, '/'>;
  onNavigate: (page: PublicPagePath) => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

export const LegalPages: React.FC<LegalPagesProps> = ({
  page,
  onNavigate,
  theme = 'dark',
  onToggleTheme,
}) => {
  const contactEmail = getPublicContactEmail();

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, target: PublicPagePath) => {
    e.preventDefault();
    onNavigate(target);
  };

  const navItems: { path: Exclude<PublicPagePath, '/'>; label: string }[] = [
    { path: '/about', label: 'About' },
    { path: '/privacy', label: 'Privacy' },
    { path: '/terms', label: 'Terms' },
    { path: '/contact', label: 'Contact' },
  ];

  return (
    <div className="relative min-h-[100dvh] w-screen bg-canvas text-ink flex flex-col justify-between overflow-x-hidden selection:bg-coral selection:text-white">
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute inset-0 studio-hairline-grid" />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-border bg-canvas/85 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="flex items-center gap-2.5 text-ink focus:outline-none group shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center transition-colors group-hover:border-ink/25">
              <KivoMonogram className="w-5 h-5" />
            </div>
            <span className="font-display font-bold text-[17px] tracking-tight text-ink">
              Kivo <span className="studio-accent-text">Sync</span>
            </span>
          </a>

          <nav aria-label="Publisher pages" className="flex items-center gap-4 sm:gap-6 text-[13px] font-medium overflow-x-auto">
            {navItems.map((item) => {
              const active = page === item.path;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => handleLinkClick(e, item.path)}
                  className={`transition-colors whitespace-nowrap ${
                    active ? 'text-coral font-semibold' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle color theme"
                className="w-9 h-9 rounded-lg bg-surface hover:bg-surface-elevated border border-border text-ink-muted hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 w-full flex-1 px-4 sm:px-6 py-10 sm:py-16">
        <div className="max-w-3xl mx-auto">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-ink-muted hover:text-ink transition-colors mb-8"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Kivo Sync Lobby</span>
          </a>

          {page === '/about' && (
            <article className="space-y-8">
              <header className="space-y-3 border-b border-border pb-6">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-coral">
                  <Info className="w-3.5 h-3.5" />
                  <span>About Kivo Sync</span>
                </div>
                <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-ink">
                  Synchronized watch parties &amp; music rooms without friction.
                </h1>
                <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                  Kivo Sync is a real-time media room platform designed for friends, couples, and
                  small communities who want to watch videos, queue music, and talk together in
                  lockstep across desktop and mobile browsers.
                </p>
              </header>

              <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="studio-card rounded-xl p-5 space-y-2">
                  <h2 className="font-display font-bold text-base text-ink">
                    Frame-Locked Playback
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                    Every play, pause, seek, and queue change is synchronized via low-latency
                    WebSockets with drift correction so participants stay aligned even on variable
                    mobile connections.
                  </p>
                </div>
                <div className="studio-card rounded-xl p-5 space-y-2">
                  <h2 className="font-display font-bold text-base text-ink">
                    Host &amp; Co-Admin Control
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                    Room creators approve knocking guests in a private waiting lobby and keep
                    playback controls dedicated to the host and trusted co-admins.
                  </p>
                </div>
                <div className="studio-card rounded-xl p-5 space-y-2">
                  <h2 className="font-display font-bold text-base text-ink">
                    Ephemeral by Default
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                    Kivo Sync requires no account sign-up or saved history. Rooms exist only for
                    your live session and clear automatically when everyone leaves.
                  </p>
                </div>
                <div className="studio-card rounded-xl p-5 space-y-2">
                  <h2 className="font-display font-bold text-base text-ink">
                    Voice, Polls &amp; Mood Themes
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                    Drop into peer-to-peer WebRTC voice chat, send quoted replies, run live chat
                    polls, react with stickers, and switch room mood palettes on the fly.
                  </p>
                </div>
              </section>

              <AdSenseSlot slotId={import.meta.env.VITE_ADSENSE_LANDING_SLOT} format="horizontal" />
            </article>
          )}

          {page === '/privacy' && (
            <article className="space-y-8">
              <header className="space-y-3 border-b border-border pb-6">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-coral">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Privacy Policy</span>
                </div>
                <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-ink">
                  Privacy &amp; Advertising Disclosures
                </h1>
                <p className="text-xs font-mono text-ink-subtle">
                  Last updated: December 2026
                </p>
              </header>

              <div className="space-y-6 text-sm text-ink-muted leading-relaxed">
                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    1. Ephemeral Room Architecture
                  </h2>
                  <p>
                    Kivo Sync is built to be ephemeral. We do not require user accounts, passwords,
                    or persistent profiles to create or join a room. Chat messages, live polls,
                    queues, and room codes live temporarily in active server memory for synchronization
                    and are automatically purged after all participants leave and the inactivity
                    window expires.
                  </p>
                </section>

                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    2. Local Browser Storage
                  </h2>
                  <p>
                    To make returning to Kivo Sync convenient, your browser stores lightweight
                    preferences locally using <code className="font-mono text-xs text-ink">localStorage</code>{' '}
                    (such as your display nickname, selected avatar icon, and light/dark theme
                    choice). This preference data remains on your device unless cleared by you.
                  </p>
                </section>

                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    3. Google AdSense &amp; Third-Party Cookies
                  </h2>
                  <p>
                    Kivo Sync may display advertisements served by Google AdSense on editorial and
                    landing pages. Third-party vendors, including Google, use cookies to serve ads
                    based on a visitor&apos;s prior visits to Kivo Sync or other websites on the
                    Internet.
                  </p>
                  <p>
                    Google&apos;s use of advertising cookies enables it and its partners to serve
                    ads to visitors based on their visit to this site and/or other sites online.
                    Users may opt out of personalized advertising at any time by visiting{' '}
                    <a
                      href="https://adssettings.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-coral hover:underline inline-flex items-center gap-1"
                    >
                      <span>Google Ads Settings</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>{' '}
                    or manage third-party vendor cookies via{' '}
                    <a
                      href="https://www.aboutads.info/choices/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-coral hover:underline inline-flex items-center gap-1"
                    >
                      <span>aboutads.info</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    .
                  </p>
                </section>

                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    4. WebRTC Voice &amp; Third-Party Media Embeds
                  </h2>
                  <p>
                    Voice chat uses WebRTC peer-to-peer connections routed with standard ICE/STUN
                    negotiation so live audio is not recorded by Kivo Sync. Embedded YouTube videos
                    and external websites viewed through Watch Party or Web Browser modes are
                    governed by their respective platform privacy policies, including the{' '}
                    <a
                      href="https://policies.google.com/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-coral hover:underline inline-flex items-center gap-1"
                    >
                      <span>Google Privacy Policy</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    .
                  </p>
                </section>

                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    5. Privacy Inquiries
                  </h2>
                  <p>
                    Questions about this Privacy Policy or data handling can be sent directly to{' '}
                    <a href={`mailto:${contactEmail}`} className="text-coral hover:underline font-medium">
                      {contactEmail}
                    </a>
                    .
                  </p>
                </section>
              </div>
            </article>
          )}

          {page === '/terms' && (
            <article className="space-y-8">
              <header className="space-y-3 border-b border-border pb-6">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-coral">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Terms of Service</span>
                </div>
                <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-ink">
                  Terms of Use
                </h1>
                <p className="text-xs font-mono text-ink-subtle">
                  Last updated: December 2026
                </p>
              </header>

              <div className="space-y-6 text-sm text-ink-muted leading-relaxed">
                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    1. Acceptable Use
                  </h2>
                  <p>
                    By creating or joining a Kivo Sync room, you agree to use the service lawfully
                    and respectfully. You must not use Kivo Sync to distribute malicious links,
                    harass other participants, attempt unauthorized access to private rooms, or
                    circumvent third-party platform security controls.
                  </p>
                </section>

                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    2. User-Shared Links &amp; Copyright Compliance
                  </h2>
                  <p>
                    Kivo Sync does not host or permanently store third-party video files. Hosts and
                    co-admins are solely responsible for the URLs, embedded media, and websites
                    shared inside their private sessions. Embedded YouTube content remains subject
                    to the{' '}
                    <a
                      href="https://www.youtube.com/t/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-coral hover:underline inline-flex items-center gap-1"
                    >
                      <span>YouTube Terms of Service</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    .
                  </p>
                  <p>
                    To report abuse or submit a copyright inquiry, contact{' '}
                    <a href={`mailto:${contactEmail}`} className="text-coral hover:underline font-medium">
                      {contactEmail}
                    </a>
                    .
                  </p>
                </section>

                <section className="studio-card rounded-xl p-6 space-y-2.5">
                  <h2 className="font-display font-bold text-lg text-ink">
                    3. Host Authority &amp; Ephemeral Availability
                  </h2>
                  <p>
                    Room hosts decide who enters a private session and may mute, revoke permissions,
                    or remove guests at any time. Because rooms are ephemeral, Kivo Sync is provided
                    &ldquo;as is&rdquo; without guarantees of uninterrupted uptime or permanent
                    session retention.
                  </p>
                </section>
              </div>
            </article>
          )}

          {page === '/contact' && (
            <article className="space-y-8">
              <header className="space-y-3 border-b border-border pb-6">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-coral">
                  <Mail className="w-3.5 h-3.5" />
                  <span>Contact</span>
                </div>
                <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-ink">
                  Reach the Kivo Sync Team
                </h1>
                <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                  Need assistance with room sync, privacy disclosures, advertising inquiries, or
                  content moderation notices? Contact our support desk directly.
                </p>
              </header>

              <div className="studio-card rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-6">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider text-ink-subtle">
                      Direct Support Email
                    </div>
                    <a
                      href={`mailto:${contactEmail}`}
                      className="mt-1 inline-block font-display font-bold text-xl sm:text-2xl text-coral hover:underline"
                    >
                      {contactEmail}
                    </a>
                  </div>
                  <a
                    href={`mailto:${contactEmail}?subject=Kivo%20Sync%20Inquiry`}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-coral hover:bg-coral-hover text-white font-display font-semibold text-sm transition-colors"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Send Email</span>
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs sm:text-sm">
                  <div className="p-4 rounded-xl bg-surface-elevated border border-border space-y-1.5">
                    <div className="font-display font-semibold text-ink">Playback &amp; Bugs</div>
                    <p className="text-ink-muted leading-relaxed">
                      Include your device type and browser version if reporting audio or sync drift.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-elevated border border-border space-y-1.5">
                    <div className="font-display font-semibold text-ink">Privacy &amp; Ads</div>
                    <p className="text-ink-muted leading-relaxed">
                      Inquiries regarding AdSense disclosures, cookie preferences, or compliance.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-elevated border border-border space-y-1.5">
                    <div className="font-display font-semibold text-ink">Abuse &amp; DMCA</div>
                    <p className="text-ink-muted leading-relaxed">
                      Report misuse or intellectual property notices for prompt review.
                    </p>
                  </div>
                </div>
              </div>
            </article>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-border bg-canvas py-8 px-4 sm:px-6 relative z-10">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-2.5 text-ink">
            <div className="w-6 h-6 rounded-md bg-surface-elevated border border-border flex items-center justify-center">
              <KivoMonogram className="w-3.5 h-3.5" />
            </div>
            <span className="font-display font-bold text-sm">Kivo Sync</span>
            <span className="text-ink-subtle font-mono text-xs">· Ephemeral Media Rooms</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-ink-muted">
            <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-ink transition-colors">
              Home
            </a>
            <a href="/about" onClick={(e) => handleLinkClick(e, '/about')} className="hover:text-ink transition-colors">
              About
            </a>
            <a href="/privacy" onClick={(e) => handleLinkClick(e, '/privacy')} className="hover:text-ink transition-colors">
              Privacy Policy
            </a>
            <a href="/terms" onClick={(e) => handleLinkClick(e, '/terms')} className="hover:text-ink transition-colors">
              Terms
            </a>
            <a href="/contact" onClick={(e) => handleLinkClick(e, '/contact')} className="hover:text-ink transition-colors">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
