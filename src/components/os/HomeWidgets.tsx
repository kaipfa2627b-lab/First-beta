import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  Columns2,
  Download,
  FileUp,
  Folder,
  PenTool,
  RotateCcw,
  ScanLine,
  Upload,
} from 'lucide-react';
import { getLiveScheduleStatus, WEEKDAYS_FULL } from '../../lib/scheduleUtils';
import { type BackupImportSummary, getDismissedMappeSuggestions } from '../../lib/storage';
import type {
  AppId,
  BookRecord,
  Notebook,
  NotebookPage,
  OrdnerMappe,
  ScannedDocRecord,
  ScheduleEntry,
} from '../../types/os';
import { computeMissingScheduleMappen, formatMappeTitle } from '../apps/MeinOrdnerApp';
import { PWAInstallButton } from './PWAInstallButton';

const SCANNER_HERO_IMG = '/src/assets/images/worksheet_scanner_hero_1796931379995.jpg';

interface HomeWidgetsProps {
  books: BookRecord[];
  activeBookId: string | null;
  notebooks: Notebook[];
  activeNotebookId: string | null;
  latestPages: NotebookPage[];
  scheduleEntries: ScheduleEntry[];
  mappen: OrdnerMappe[];
  scannedDocs: ScannedDocRecord[];
  now: Date;
  isPhoneLayout: boolean;
  liveSyncState?: 'connected' | 'reconnecting' | 'offline' | 'unreachable';
  syncChannel?: string;
  pairedDeviceLabel?: string | null;
  onOpenApp: (app: AppId) => void;
  onOpenSplitStudy: () => void;
  onResetAllStorage?: () => Promise<void>;
  onExportBackup?: () => Promise<void>;
  onImportBackup?: (file: File) => Promise<BackupImportSummary>;
}

export const HomeWidgets: React.FC<HomeWidgetsProps> = ({
  books,
  activeBookId,
  notebooks,
  activeNotebookId,
  latestPages,
  scheduleEntries,
  mappen,
  scannedDocs,
  now,
  isPhoneLayout,
  liveSyncState = 'reconnecting',
  syncChannel,
  pairedDeviceLabel,
  onOpenApp,
  onOpenSplitStudy,
  onResetAllStorage,
  onExportBackup,
  onImportBackup,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const activeBook = books.find((b) => b.id === activeBookId) ?? books[0] ?? null;
  const activeNotebook = notebooks.find((n) => n.id === activeNotebookId) ?? notebooks[0] ?? null;
  const latestScan = scannedDocs[0] ?? null;

  const latestNotebookPage = useMemo(() => {
    if (!activeNotebook) return latestPages[0] ?? null;
    const forActive = latestPages.filter((p) => p.notebookId === activeNotebook.id);
    return forActive[0] ?? latestPages[0] ?? null;
  }, [activeNotebook, latestPages]);

  const liveSchedule = useMemo(
    () => getLiveScheduleStatus(scheduleEntries, now),
    [scheduleEntries, now]
  );

  const missingMappen = useMemo(
    () =>
      computeMissingScheduleMappen(
        scheduleEntries,
        mappen,
        getDismissedMappeSuggestions()
      ),
    [scheduleEntries, mappen]
  );

  const dayIndex = now.getDay();
  const todayLabel =
    dayIndex >= 1 && dayIndex <= 5 ? WEEKDAYS_FULL[dayIndex - 1] : 'Wochenende';

  return (
    <div className={isPhoneLayout ? 'p-4 space-y-4 pb-20' : 'p-6 lg:p-10 max-w-6xl mx-auto pb-28'}>
      {/* Quiet Greeting Header */}
      <div className="mb-5 sm:mb-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance">
            Dein Lern-Arbeitsplatz
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Fachbuch, Collegeblock, Arbeitsblatt-Scanner, Mein Ordner und Stundenplan direkt griffbereit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.currentTarget.value = '';
              if (!f || !onImportBackup) return;
              setBackupBusy(true);
              setBackupFeedback(null);
              try {
                const res = await onImportBackup(f);
                setBackupFeedback({
                  ok: true,
                  text: `Backup geladen: ${res.mappenCount} Mappen, ${res.pagesCount} Blockseiten, ${res.timetableCount} Stunden, ${res.docsCount} Scans.`,
                });
              } catch (err) {
                setBackupFeedback({
                  ok: false,
                  text:
                    err instanceof Error
                      ? err.message
                      : 'Backup konnte nicht eingelesen werden.',
                });
              } finally {
                setBackupBusy(false);
              }
            }}
          />
          <PWAInstallButton compact={isPhoneLayout} />
          {onExportBackup && (
            <button
              type="button"
              disabled={backupBusy}
              onClick={async () => {
                setBackupBusy(true);
                setBackupFeedback(null);
                try {
                  await onExportBackup();
                  setBackupFeedback({
                    ok: true,
                    text: 'Lernpaket-Backup heruntergeladen (Stundenplan, Mappen, Collegeblock & Scans).',
                  });
                } catch {
                  setBackupFeedback({
                    ok: false,
                    text: 'Backup konnte nicht erstellt werden.',
                  });
                } finally {
                  setBackupBusy(false);
                }
              }}
              title="Alle LernOS-Daten (Mappen, Block, Plan, Scans) als Backup exportieren"
              className="min-h-[42px] px-3 py-2 rounded-xl bg-white/88 dark:bg-slate-900/88 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>{isPhoneLayout ? 'Backup' : 'Backup sichern'}</span>
            </button>
          )}
          {onImportBackup && (
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => backupInputRef.current?.click()}
              title="Lernpaket-Backup wiederherstellen"
              className="min-h-[42px] px-3 py-2 rounded-xl bg-white/88 dark:bg-slate-900/88 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{isPhoneLayout ? 'Import' : 'Backup laden'}</span>
            </button>
          )}
          {onResetAllStorage &&
            (confirmReset ? (
              <div className="flex items-center gap-1.5 bg-white/95 dark:bg-slate-900/95 border border-rose-300 dark:border-rose-800 rounded-xl px-2.5 py-1.5 shadow-sm">
                <span className="text-xs text-rose-700 dark:text-rose-300 font-medium whitespace-nowrap">
                  Alles auf 0?
                </span>
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={async () => {
                    setIsResetting(true);
                    try {
                      await onResetAllStorage();
                    } finally {
                      setIsResetting(false);
                      setConfirmReset(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {isResetting ? 'Löscht…' : 'Zurücksetzen'}
                </button>
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium cursor-pointer"
                >
                  Abbrechen
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                title="Alle Fächer, Bücher, Stunden und Notizen auf 0 zurücksetzen"
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/88 dark:bg-slate-900/88 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Auf 0 zurücksetzen</span>
              </button>
            ))}
          {!isPhoneLayout && (
            <button
              type="button"
              onClick={onOpenSplitStudy}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
            >
              <Columns2 className="w-4 h-4" />
              <span>Split-Screen: Fachbuch + Collegeblock</span>
            </button>
          )}
        </div>
      </div>

      {backupFeedback && (
        <div
          className={`mb-4 rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 border ${
            backupFeedback.ok
              ? 'bg-emerald-50/95 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50/95 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {backupFeedback.ok ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{backupFeedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setBackupFeedback(null)}
            className="text-xs font-medium underline cursor-pointer shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* 4 Core OS Widgets */}
      <div
        className={
          isPhoneLayout
            ? 'grid grid-cols-1 gap-4'
            : 'grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch'
        }
      >
        {/* WIDGET 1: FACHBUCH */}
        <div className="rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Fachbuch
                  </h2>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {books.length > 0
                      ? `${books.length} ${books.length === 1 ? 'Buch' : 'Bücher'} gespeichert`
                      : '0 Bücher · PDF dauerhaft sichern'}
                  </div>
                </div>
              </div>
            </div>

            {activeBook ? (
              <div className="flex items-start gap-3.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 mb-4">
                {activeBook.coverDataUrl ? (
                  <img
                    src={activeBook.coverDataUrl}
                    alt={activeBook.title}
                    referrerPolicy="no-referrer"
                    className="w-16 h-22 object-cover rounded-md border border-slate-200 dark:border-slate-700 bg-white shrink-0 shadow-xs"
                  />
                ) : (
                  <div className="w-16 h-22 rounded-md bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0">
                    <BookOpen className="w-6 h-6 text-slate-400" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {activeBook.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 font-mono-tabular">
                    Seite {activeBook.lastPage} von {activeBook.pageCount}
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mt-2.5 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 rounded-full"
                      style={{
                        width: `${Math.round(
                          (activeBook.lastPage / Math.max(1, activeBook.pageCount)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-center mb-4">
                <FileUp className="w-6 h-6 text-sky-600 dark:text-sky-400 mx-auto mb-2" />
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Lade dein Fachbuch einmalig als PDF hoch. Alle Seiten bleiben als Bilder
                  gespeichert.
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenApp('fachbuch')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>{activeBook ? 'Weiterlesen' : 'PDF hochladen & öffnen'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* WIDGET 2: DIGITALER COLLEGEBLOCK */}
        <div className="rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <PenTool className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Collegeblock
                  </h2>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeNotebook?.name || 'Liniert'} · Stift & Marker
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 mb-4">
              {latestNotebookPage?.thumbnailDataUrl ? (
                <img
                  src={latestNotebookPage.thumbnailDataUrl}
                  alt="Aktuelle Collegeblock-Seite"
                  referrerPolicy="no-referrer"
                  className="w-16 h-22 object-cover rounded-md border border-slate-200 dark:border-slate-700 bg-white shrink-0 shadow-xs"
                />
              ) : (
                <div
                  className="w-16 h-22 rounded-md border border-slate-200 dark:border-slate-700 bg-white shrink-0 shadow-xs relative overflow-hidden"
                  aria-hidden="true"
                >
                  <div className="absolute inset-y-0 left-2.5 w-px bg-rose-300/70" />
                  <div className="mt-3 space-y-1.5 px-1.5">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <div key={i} className="h-px bg-slate-200 w-full" />
                    ))}
                  </div>
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {latestNotebookPage?.title || 'Linierte Mitschrift'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 font-mono-tabular">
                  <span>
                    {latestNotebookPage
                      ? `Seite ${latestNotebookPage.pageNumber}`
                      : 'Neue Seite'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">
                    {latestNotebookPage?.paperType || 'liniert'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  {latestNotebookPage?.strokes.length
                    ? `${latestNotebookPage.strokes.length} Stiftzüge gespeichert`
                    : 'Bereit für Notizen mit Stift oder Finger'}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenApp('collegeblock')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>Schreiben & Zeichnen</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* WIDGET 3: STUNDENPLAN */}
        <div className="rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Stundenplan
                  </h2>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {todayLabel} · {liveSchedule.todayEntries.length} Stunden
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 mb-4">
              {liveSchedule.todayEntries.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 text-center">
                  Keine Stunden eingetragen.
                </div>
              ) : (
                liveSchedule.todayEntries.slice(0, 3).map((entry) => {
                  const isCurrent = liveSchedule.currentLesson?.id === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                        isCurrent
                          ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                          : 'border-slate-200/70 dark:border-slate-700/60 bg-slate-50 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {entry.ce ? `${entry.ce} · ${entry.subject}` : entry.subject}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-mono-tabular shrink-0">
                        <span>{entry.startTime}</span>
                        {entry.room && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans">{entry.room}</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenApp('stundenplan')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>Stundenplan öffnen</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* WIDGET 4: MEIN ORDNER (CE-Mappen) */}
        <div className="rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Folder className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Mein Ordner
                  </h2>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {mappen.length} {mappen.length === 1 ? 'CE-Mappe' : 'CE-Mappen'}
                    {missingMappen.length > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-sky-600 dark:text-sky-400 font-medium">
                          {missingMappen.length} Stundenplan-Vorschlag
                          {missingMappen.length > 1 ? 'e' : ''}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 mb-4">
              {missingMappen.length > 0 && (
                <div className="px-3 py-2 rounded-xl bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/80 text-xs text-sky-900 dark:text-sky-100">
                  Neues Fach im Stundenplan: <strong>{missingMappen[0].subject}</strong> (
                  {missingMappen[0].teacher}) — Mappe anlegen?
                </div>
              )}

              {mappen.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 text-center">
                  Mappen im Format „CE - Lehrer“ anlegen.
                </div>
              ) : (
                mappen.slice(0, 3).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-700/60 bg-slate-50 dark:bg-slate-800/60 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{ backgroundColor: m.color }}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {formatMappeTitle(m.ce, m.teacher)}
                      </span>
                    </div>
                    <span className="text-slate-500 dark:text-slate-400 font-mono-tabular shrink-0">
                      {m.notes.length} Eintr.
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenApp('ordner')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>Mein Ordner öffnen</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* WIDGET 5: ARBEITSBLATT SCANNEN & GOOGLE DOCS LIVE-SPIEGEL */}
        <div
          className={`rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm ${
            isPhoneLayout ? '' : 'md:col-span-2'
          }`}
        >
          <div
            className={
              isPhoneLayout
                ? 'flex flex-col gap-4'
                : 'grid grid-cols-1 md:grid-cols-12 gap-5 items-center'
            }
          >
            <div className={isPhoneLayout ? '' : 'md:col-span-5'}>
              <div className="relative aspect-16/10 w-full overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800">
                {!heroImgFailed ? (
                  <img
                    src={SCANNER_HERO_IMG}
                    alt="Arbeitsblatt scannen und auf Tablet als Google Docs bearbeiten"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400">
                    <Camera className="w-8 h-8" />
                    <span className="text-xs">Arbeitsblatt-Scanner</span>
                  </div>
                )}
              </div>
            </div>

            <div className={isPhoneLayout ? 'space-y-3' : 'md:col-span-7 flex flex-col justify-between gap-4'}>
              <div>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-500/12 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                    <ScanLine className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Arbeitsblatt scannen
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {scannedDocs.length > 0
                        ? `${scannedDocs.length} ${scannedDocs.length === 1 ? 'Dokument' : 'Dokumente'} · Google Docs Live-Spiegel`
                        : '0 Dokumente · Foto → Google Docs → Live auf Tablet'}
                    </div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Fotografiere oder lade ein Arbeitsblatt hoch. Es wird automatisch als
                  bearbeitbares Dokument in dein Google Docs übernommen und 1:1 live vom Handy
                  auf dein Tablet gespiegelt.
                </p>

                <div className="mt-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        liveSyncState === 'connected'
                          ? 'bg-emerald-500'
                          : liveSyncState === 'reconnecting'
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-rose-500'
                      }`}
                    />
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-200 truncate">
                      Live-Kanal: {syncChannel || 'PFA-26-27B'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {pairedDeviceLabel
                      ? `Gekoppelt: ${pairedDeviceLabel}`
                      : liveSyncState === 'connected'
                      ? 'Empfangsbereit'
                      : liveSyncState === 'unreachable'
                      ? 'App nicht veröffentlicht'
                      : liveSyncState === 'offline'
                      ? 'Offline'
                      : 'Verbinde…'}
                  </span>
                </div>

                {latestScan && (
                  <div className="mt-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-900 dark:text-white truncate">
                      Zuletzt: {latestScan.title}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {latestScan.googleDocUrl ? 'Google Docs verknüpft' : latestScan.subject}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenApp('scanner')}
                  className="flex-1 min-w-[180px] min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Arbeitsblatt scannen & öffnen</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
