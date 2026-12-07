import { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Sun, ChevronRight, ChevronLeft, Calendar, Settings2, RotateCcw,
  Sparkles, Image as ImageIcon, FileText, MessageSquare, BookOpen,
  Plus, Trash2, GripVertical, CheckCircle2, Timer,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { useDailyMuslimStorage } from '@/hooks/useDailyMuslimStorage';
import {
  DailyMuslimGoal, PRAYER_SECTIONS, DAILY_EMOJI_OPTIONS,
} from '@/types/dailyMuslim';
import { DailyMuslimExportTable } from '@/components/DailyMuslimExportTable';
import { MiniPomodoro } from '@/components/MiniPomodoro';
import { PrayerTimesBar, PrayerTimeBadge } from '@/components/PrayerTimesBar';
import { PrayerKey, usePrayerTimes } from '@/hooks/usePrayerTimes';
import { useLocalStorage } from '@/hooks/useLocalStorage';

const toDateKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const addDays = (d: Date, n: number) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};

const formatArabicFull = (d: Date) =>
  d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const formatArabicShort = (d: Date) =>
  d.toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });

const DailyMuslim = () => {
  const { progress, isLoaded, saveSettings, updateDayProgress, getDayProgress, clearProgress } = useDailyMuslimStorage();
  const {
    progress: hafezonProgress,
    updateDailyProgress: updateHafezProgress,
    getDailyProgress: getHafezProgress,
  } = useLocalStorage();

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [view, setView] = useState<'day' | 'week' | 'month'>('day');
  const [showSettings, setShowSettings] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [exportMode, setExportMode] = useState<null | 'day' | 'week' | 'month'>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [newGoalLabel, setNewGoalLabel] = useState('');
  const [newGoalIcon, setNewGoalIcon] = useState('⭐');
  const [newGoalSection, setNewGoalSection] = useState('fajr');

  const exportRef = useRef<HTMLDivElement>(null);

  const goals = progress?.settings?.goals || [];
  const selectedKey = toDateKey(selectedDate);

  // grouped goals for display
  const goalsBySection = useMemo(() => PRAYER_SECTIONS.map(sec => ({
    section: sec,
    items: goals.filter(g => g.sectionId === sec.id).sort((a, b) => a.order - b.order),
  })), [goals]);

  const dayProgress = getDayProgress(selectedKey);
  const totalGoals = goals.length;
  const completedGoals = goals.filter(g => dayProgress[g.id]).length;
  const dayPct = totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : 0;

  const hafezonTask = useMemo(
    () => hafezonProgress?.tasks?.find(t => t.date === selectedKey) ?? null,
    [hafezonProgress, selectedKey]
  );
  // يوم بلا حفظ جديد: يوم راحة، أو فترة مراجعة مكثفة، أو جدول قديم محفوظ بالتسمية السابقة
  const restLabel = hafezonTask?.newMemorization?.unitLabel || '';
  const isRestDay = !!hafezonTask?.intensive || restLabel.startsWith('يوم راحة') || restLabel === 'يوم مراجعة';
  const hafezDayProgress = getHafezProgress(selectedKey);

  const { times: prayerTimes } = usePrayerTimes();
  const duhaOffset = progress?.settings?.duhaMinutesAfterSunrise ?? 180;
  const customDuhaTime = useMemo(() => {
    if (!prayerTimes) return undefined;
    return new Date(prayerTimes.sunrise.getTime() + duhaOffset * 60_000);
  }, [prayerTimes, duhaOffset]);
  const fmt12 = (d: Date) =>
    d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', hour12: true });

  const reorderGoals = (dragged: string, target: string) => {
    if (dragged === target) return;
    const dg = goals.find(g => g.id === dragged);
    const tg = goals.find(g => g.id === target);
    if (!dg || !tg || dg.sectionId !== tg.sectionId) return;
    const section = goals.filter(g => g.sectionId === dg.sectionId).sort((a, b) => a.order - b.order);
    const from = section.findIndex(g => g.id === dragged);
    const to   = section.findIndex(g => g.id === target);
    const reordered = [...section];
    const [item] = reordered.splice(from, 1);
    reordered.splice(to, 0, item);
    const others = goals.filter(g => g.sectionId !== dg.sectionId);
    saveSettings({ ...progress.settings, goals: [...others, ...reordered.map((g, i) => ({ ...g, order: i }))] });
  };

  // Arab week starts on Saturday (day 6). Find Saturday of the week containing selectedDate.
  const weekDates = useMemo(() => {
    const day = selectedDate.getDay(); // 0=Sun…6=Sat
    const daysFromSat = (day + 1) % 7; // Sat→0, Sun→1, …, Fri→6
    const weekStart = addDays(selectedDate, -daysFromSat);
    return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  }, [selectedDate]);

  // dates for month view (calendar month containing selectedDate)
  const monthDates = useMemo(() => {
    const y = selectedDate.getFullYear();
    const m = selectedDate.getMonth();
    const days = new Date(y, m + 1, 0).getDate();
    return Array.from({ length: days }, (_, i) => new Date(y, m, i + 1));
  }, [selectedDate]);

  const toggleGoal = (goalId: string) => {
    updateDayProgress(selectedKey, goalId, !dayProgress[goalId]);
  };

  const addCustomGoal = () => {
    if (!newGoalLabel.trim()) return;
    const newGoal: DailyMuslimGoal = {
      id: `custom-${Date.now()}`,
      label: newGoalLabel.trim(),
      icon: newGoalIcon,
      sectionId: newGoalSection,
      order: goals.length,
    };
    saveSettings({ goals: [...goals, newGoal] });
    setNewGoalLabel('');
    setNewGoalIcon('⭐');
    toast.success('تمت إضافة الهدف');
  };

  const removeGoal = (id: string) => {
    saveSettings({ goals: goals.filter(g => g.id !== id) });
  };

  const moveGoal = (id: string, dir: 'up' | 'down') => {
    const idx = goals.findIndex(g => g.id === id);
    if (idx < 0) return;
    const goal = goals[idx];
    const sameSection = goals.filter(g => g.sectionId === goal.sectionId).sort((a, b) => a.order - b.order);
    const sIdx = sameSection.findIndex(g => g.id === id);
    const target = dir === 'up' ? sameSection[sIdx - 1] : sameSection[sIdx + 1];
    if (!target) return;
    const swapped = goals.map(g => {
      if (g.id === goal.id) return { ...g, order: target.order };
      if (g.id === target.id) return { ...g, order: goal.order };
      return g;
    });
    saveSettings({ goals: swapped });
  };

  const handleReset = () => setShowResetConfirm(true);

  const confirmReset = () => {
    clearProgress();
    toast.success('تمت إعادة التعيين');
    setShowResetConfirm(false);
  };

  // ================= EXPORT =================
  const runExport = async (kind: 'day' | 'week' | 'month', as: 'image' | 'pdf') => {
    setExportMode(kind);
    // wait for off-screen render
    await new Promise(r => setTimeout(r, 100));
    if (!exportRef.current) {
      setExportMode(null);
      return;
    }
    setIsExporting(true);
    toast.info('جاري تحضير الملف...');
    try {
      if (document.fonts?.ready) await document.fonts.ready;
      await new Promise(r => setTimeout(r, 250));
      const canvas = await html2canvas(exportRef.current, {
        backgroundColor: '#ffffff',
        scale: as === 'image' ? 3 : 2,
        useCORS: true,
        logging: false,
        windowWidth: 1400,
      });
      if (as === 'image') {
        const link = document.createElement('a');
        link.download = `daily-muslim-${kind}-${selectedKey}.png`;
        link.href = canvas.toDataURL('image/png', 1.0);
        link.click();
      } else {
        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const margin = 8;
        const availW = pageW - margin * 2;
        const availH = pageH - margin * 2;
        const ratio = Math.min(availW / canvas.width, availH / canvas.height);
        const w = canvas.width * ratio;
        const h = canvas.height * ratio;
        pdf.addImage(imgData, 'JPEG', margin + (availW - w) / 2, margin + (availH - h) / 2, w, h);
        pdf.save(`daily-muslim-${kind}-${selectedKey}.pdf`);
      }
      toast.success('تم التصدير بنجاح');
    } catch (e) {
      console.error(e);
      toast.error('حدث خطأ أثناء التصدير');
    } finally {
      setIsExporting(false);
      setExportMode(null);
    }
  };

  const exportDates = useMemo(() => {
    if (exportMode === 'day') return [selectedKey];
    if (exportMode === 'week') return weekDates.map(toDateKey);
    if (exportMode === 'month') return monthDates.map(toDateKey);
    return [selectedKey];
  }, [exportMode, selectedKey, weekDates, monthDates]);

  const exportTitle =
    exportMode === 'day' ? `متتبع يوم المسلم - ${formatArabicShort(selectedDate)}` :
    exportMode === 'week' ? 'متتبع يوم المسلم - الأسبوع' :
    exportMode === 'month' ? `متتبع يوم المسلم - ${selectedDate.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}` :
    'متتبع يوم المسلم';

  if (!isLoaded || !progress) {
    return (
      <div className="min-h-screen bg-background islamic-pattern flex items-center justify-center">
        <div className="animate-pulse text-primary">جاري التحميل...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background islamic-pattern">
      <div className="container max-w-6xl py-8 px-4 relative">
        <header className="text-center mb-8 animate-fade-in">
          <div className="inline-flex items-center justify-center p-4 rounded-2xl bg-primary/10 mb-4 glow-emerald">
            <Sun className="h-12 w-12 text-primary" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-foreground mb-3">متتبع يوم المسلم</h1>
          <p className="text-lg text-muted-foreground max-w-xl mx-auto">
            نظّم يومك حول الصلوات الخمس وتابع أهدافك الإيمانية بانتظام
          </p>
        </header>

        <main className="space-y-6 animate-fade-in">
          {/* أوقات الصلاة */}
          <PrayerTimesBar />

          {/* أزرار الإعدادات وإعادة التعيين — أعلى الصفحة */}
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowSettings(s => !s)} className="gap-1">
              <Settings2 className="h-4 w-4" />{showSettings ? 'إخفاء الإعدادات' : 'الإعدادات'}
            </Button>
            <Button variant="destructive" size="sm" onClick={handleReset} className="gap-1">
              <RotateCcw className="h-4 w-4" />إعادة تعيين
            </Button>
          </div>

          {/* الإعدادات */}
          {showSettings && (
            <Card className="card-islamic">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings2 className="h-5 w-5 text-primary" />
                  إدارة الأهداف
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  أضف أو احذف أو رتّب أهدافك حسب أوقات الصلاة. الأهداف الافتراضية مقترحات يمكنك حذف أيٍّ منها.
                </p>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* إضافة هدف جديد */}
                <div className="border border-dashed border-primary/40 rounded-lg p-4 space-y-3">
                  <p className="text-sm font-medium flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    إضافة هدف جديد
                  </p>
                  <div className="grid gap-2 md:grid-cols-[1fr_auto_auto]">
                    <Input
                      value={newGoalLabel}
                      onChange={e => setNewGoalLabel(e.target.value)}
                      placeholder="اسم الهدف"
                      dir="rtl"
                      maxLength={60}
                      onKeyDown={e => e.key === 'Enter' && addCustomGoal()}
                    />
                    <select
                      value={newGoalSection}
                      onChange={e => setNewGoalSection(e.target.value)}
                      className="rounded-md border border-input bg-background px-3 text-sm h-10"
                    >
                      {PRAYER_SECTIONS.map(s => (
                        <option key={s.id} value={s.id}>{s.icon} {s.name}</option>
                      ))}
                    </select>
                    <Button onClick={addCustomGoal} disabled={!newGoalLabel.trim()} className="btn-primary-islamic gap-1">
                      <Plus className="h-4 w-4" />إضافة
                    </Button>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">اختر أيقونة</p>
                    <div className="flex flex-wrap gap-1">
                      {DAILY_EMOJI_OPTIONS.map(em => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setNewGoalIcon(em)}
                          className={cn(
                            'w-9 h-9 rounded-md text-lg transition-all',
                            newGoalIcon === em ? 'bg-primary/20 ring-2 ring-primary' : 'hover:bg-accent'
                          )}
                        >{em}</button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* ضبط وقت الضحى */}
                <div className="border border-primary/20 rounded-lg p-4 space-y-3 bg-primary/2">
                  <p className="text-sm font-medium flex items-center gap-2">
                    <span className="text-lg">🌤️</span>وقت صلاة الضحى
                  </p>
                  <p className="text-xs text-muted-foreground">
                    تُحسب من وقت الشروق — اختر عدد الدقائق بعده
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {[30, 60, 90, 120, 150, 180, 210].map(mins => (
                      <button
                        key={mins}
                        onClick={() => saveSettings({ ...progress.settings, duhaMinutesAfterSunrise: mins })}
                        className={cn(
                          'text-xs px-3 py-1.5 rounded-full border transition-all',
                          duhaOffset === mins
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'border-border hover:border-primary hover:text-primary'
                        )}
                      >
                        {mins < 60 ? `${mins} د` : mins % 60 === 0 ? `${mins / 60} س` : `${Math.floor(mins / 60)}س ${mins % 60}د`}
                      </button>
                    ))}
                  </div>
                  {customDuhaTime && prayerTimes && (
                    <p className="text-xs text-muted-foreground">
                      الشروق {fmt12(prayerTimes.sunrise)} ← الضحى {fmt12(customDuhaTime)}
                    </p>
                  )}
                </div>

                {/* قائمة الأهداف بالأقسام */}
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <GripVertical className="h-3.5 w-3.5" />
                  اسحب الأهداف لتغيير ترتيبها داخل كل قسم
                </p>
                {goalsBySection.map(({ section, items }) => (
                  <div key={section.id} className="space-y-2">
                    <h3 className="font-bold text-foreground flex items-center gap-2">
                      <span className="text-xl">{section.icon}</span>{section.name}
                      <span className="text-xs text-muted-foreground font-normal">({items.length})</span>
                    </h3>
                    {items.length === 0 ? (
                      <p className="text-sm text-muted-foreground italic px-3">لا توجد أهداف في هذا القسم</p>
                    ) : (
                      <div className="space-y-1.5">
                        {items.map(g => (
                          <div
                            key={g.id}
                            draggable
                            onDragStart={() => setDragId(g.id)}
                            onDragOver={e => { e.preventDefault(); setDragOverId(g.id); }}
                            onDrop={e => { e.preventDefault(); if (dragId) reorderGoals(dragId, g.id); setDragId(null); setDragOverId(null); }}
                            onDragEnd={() => { setDragId(null); setDragOverId(null); }}
                            className={cn(
                              'flex items-center gap-2 p-2 rounded-lg border transition-all cursor-grab active:cursor-grabbing select-none',
                              dragOverId === g.id ? 'border-primary bg-primary/5 scale-[1.01]' : 'bg-muted/30 border-border',
                              dragId === g.id && 'opacity-40'
                            )}
                          >
                            <GripVertical className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span className="text-xl">{g.icon}</span>
                            <span className="flex-1 text-sm">{g.label}</span>
                            <button
                              onClick={() => removeGoal(g.id)}
                              className="p-1 hover:bg-destructive/20 text-destructive rounded"
                              aria-label="delete"
                            ><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* أزرار التصدير */}
          <Card className="card-islamic">
            <CardContent className="py-4">
              <div className="flex flex-wrap items-center gap-3 justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">تحميل الجدول</p>
                  <p className="text-xs text-muted-foreground mt-0.5">احفظ جدولك كصورة أو PDF للطباعة أو المشاركة</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={isExporting} onClick={() => runExport('day', 'image')} className="gap-1.5">
                    <ImageIcon className="h-4 w-4" />تحميل صورة اليوم
                  </Button>
                  <Button size="sm" variant="outline" disabled={isExporting} onClick={() => runExport('week', 'pdf')} className="gap-1.5">
                    <FileText className="h-4 w-4" />تحميل PDF الأسبوع
                  </Button>
                  <Button size="sm" variant="outline" disabled={isExporting} onClick={() => runExport('month', 'pdf')} className="gap-1.5">
                    <FileText className="h-4 w-4" />تحميل PDF الشهر
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* العرض اليومي */}
          {view === 'day' && (
            <Card className="card-islamic">
              <CardHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(selectedDate, -1))} className="gap-1">
                    <ChevronRight className="h-4 w-4" />السابق
                  </Button>
                  <div className="text-center">
                    <CardTitle className="flex items-center gap-2 justify-center">
                      <Calendar className="h-5 w-5 text-primary" />
                      {formatArabicFull(selectedDate)}
                    </CardTitle>
                    {toDateKey(selectedDate) !== toDateKey(new Date()) && (
                      <button
                        onClick={() => setSelectedDate(new Date())}
                        className="text-xs text-primary hover:underline mt-1"
                      >العودة لليوم الحالي</button>
                    )}
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(selectedDate, 1))} className="gap-1">
                    التالي<ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* شريط التقدم العام */}
                <div className="bg-primary/5 rounded-lg p-4 border border-primary/20">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                      تقدم اليوم
                    </span>
                    <span className="font-bold text-primary">{completedGoals}/{totalGoals} ({dayPct}%)</span>
                  </div>
                  <Progress value={dayPct} className="h-2" />
                </div>

                {/* الأهداف — شبكة بطاقات (3 في الصف) */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {goalsBySection.map(({ section, items }) => {
                    const hasFajrMemTask = section.id === 'fajr' && !!hafezonTask && !isRestDay;
                    const hasAsrMemTask = section.id === 'asr' && !!hafezonTask && (
                      hafezonTask.nearReview.pages.length > 0 || hafezonTask.farReview.pages.length > 0
                    );

                    if (items.length === 0 && !hasFajrMemTask && !hasAsrMemTask) return null;

                    const sectionDone = items.filter(g => dayProgress[g.id]).length;
                    let hafezTotal = 0, hafezDone = 0;
                    if (hasFajrMemTask) {
                      hafezTotal++;
                      if (hafezDayProgress.newMemorization) hafezDone++;
                    }
                    if (hasAsrMemTask) {
                      if (hafezonTask!.nearReview.pages.length > 0) { hafezTotal++; if (hafezDayProgress.nearReview) hafezDone++; }
                      if (hafezonTask!.farReview.pages.length > 0) { hafezTotal++; if (hafezDayProgress.farReview) hafezDone++; }
                    }
                    const totalItems = items.length + hafezTotal;
                    const totalDone = sectionDone + hafezDone;
                    const allDone = totalItems > 0 && totalDone === totalItems;

                    return (
                      <div
                        key={section.id}
                        className={cn(
                          'rounded-2xl border flex flex-col overflow-hidden transition-all',
                          allDone ? 'border-primary/40 bg-primary/5' : 'border-border bg-card'
                        )}
                      >
                        {/* رأس البطاقة */}
                        <div className={cn(
                          'flex items-center justify-between px-4 py-3 border-b',
                          allDone ? 'bg-primary/10 border-primary/20' : 'bg-muted/40 border-border'
                        )}>
                          <div className="flex items-center gap-2 font-bold text-sm">
                            <span className="text-xl">{section.icon}</span>
                            <div className="flex flex-col">
                              <span>{section.name}</span>
                              {['fajr','duha','dhuhr','asr','maghrib','isha'].includes(section.id) && (() => {
                                const t = section.id === 'duha'
                                  ? customDuhaTime
                                  : prayerTimes?.[section.id as PrayerKey];
                                return t ? (
                                  <span className="text-[11px] font-medium text-primary font-mono">
                                    {fmt12(t)}
                                  </span>
                                ) : null;
                              })()}
                            </div>
                          </div>
                          <span className={cn(
                            'text-xs font-semibold px-2 py-0.5 rounded-full',
                            allDone ? 'bg-primary text-primary-foreground' : 'bg-primary/15 text-primary'
                          )}>
                            {totalDone}/{totalItems}
                          </span>
                        </div>
                        {/* قائمة الأهداف */}
                        <div className="flex flex-col divide-y divide-border/50 flex-1">
                          {items.map(g => {
                            const checked = !!dayProgress[g.id];
                            return (
                              <div
                                key={g.id}
                                className={cn(
                                  'flex items-center gap-3 px-4 py-2.5 transition-colors',
                                  checked ? 'bg-primary/5' : 'hover:bg-accent/40'
                                )}
                              >
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={() => toggleGoal(g.id)}
                                  className="h-4 w-4 cursor-pointer rounded-full shrink-0"
                                />
                                <span className="text-base shrink-0">{g.icon}</span>
                                <span
                                  onClick={() => toggleGoal(g.id)}
                                  className={cn('flex-1 text-sm cursor-pointer leading-snug', checked && 'line-through text-muted-foreground')}
                                >
                                  {g.label}
                                </span>
                                <MiniPomodoro taskLabel={`${g.icon} ${g.label}`} />
                              </div>
                            );
                          })}

                          {/* مهمة الحفظ الجديد — بعد الفجر */}
                          {hasFajrMemTask && (
                            <>
                              <div className="px-4 py-1.5 bg-primary/5 flex items-center gap-1.5 border-t border-primary/15">
                                <BookOpen className="h-3 w-3 text-primary" />
                                <span className="text-[10px] font-semibold text-primary">حفظ القرآن</span>
                              </div>
                              <HafezRow
                                icon="📖"
                                label={hafezonTask!.newMemorization.description}
                                checked={hafezDayProgress.newMemorization}
                                onToggle={() => updateHafezProgress(selectedKey, 'newMemorization', !hafezDayProgress.newMemorization)}
                              />
                            </>
                          )}

                          {/* مهام المراجعة — بعد العصر */}
                          {hasAsrMemTask && (
                            <>
                              <div className="px-4 py-1.5 bg-primary/5 flex items-center gap-1.5 border-t border-primary/15">
                                <BookOpen className="h-3 w-3 text-primary" />
                                <span className="text-[10px] font-semibold text-primary">مراجعة القرآن</span>
                              </div>
                              {hafezonTask!.nearReview.pages.length > 0 && (
                                <HafezRow
                                  icon="🔄"
                                  label={hafezonTask!.nearReview.description}
                                  checked={hafezDayProgress.nearReview}
                                  onToggle={() => updateHafezProgress(selectedKey, 'nearReview', !hafezDayProgress.nearReview)}
                                />
                              )}
                              {hafezonTask!.farReview.pages.length > 0 && (
                                <HafezRow
                                  icon="📚"
                                  label={hafezonTask!.farReview.description}
                                  checked={hafezDayProgress.farReview}
                                  onToggle={() => updateHafezProgress(selectedKey, 'farReview', !hafezDayProgress.farReview)}
                                />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {goals.length === 0 && (
                  <div className="text-center py-10 space-y-3">
                    <p className="text-muted-foreground text-sm">لا توجد أهداف بعد.</p>
                    <Button size="sm" onClick={() => setShowSettings(true)} className="gap-2">
                      <Settings2 className="h-4 w-4" /> أضف أهدافك من الإعدادات
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* العرض الأسبوعي */}
          {view === 'week' && (
            <Card className="card-islamic">
              <CardHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(selectedDate, -7))} className="gap-1">
                    <ChevronRight className="h-4 w-4" />الأسبوع السابق
                  </Button>
                  <CardTitle className="flex items-center gap-2 justify-center">
                    <Calendar className="h-5 w-5 text-primary" />
                    {formatArabicShort(weekDates[0])} — {formatArabicShort(weekDates[6])}
                  </CardTitle>
                  <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(selectedDate, 7))} className="gap-1">
                    الأسبوع التالي<ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
                  {weekDates.map(d => {
                    const k = toDateKey(d);
                    const dp = getDayProgress(k);
                    const done = goals.filter(g => dp[g.id]).length;
                    const pct = totalGoals > 0 ? Math.round((done / totalGoals) * 100) : 0;
                    const isToday = k === toDateKey(new Date());
                    const isSelected = k === selectedKey;
                    return (
                      <button
                        key={k}
                        onClick={() => { setSelectedDate(d); setView('day'); }}
                        className={cn(
                          'p-3 rounded-lg border text-center transition-all hover:border-primary',
                          isSelected ? 'border-primary bg-primary/10' : 'border-border bg-card',
                          isToday && 'ring-2 ring-primary/50'
                        )}
                      >
                        <div className="text-xs text-muted-foreground mb-1">
                          {d.toLocaleDateString('ar-EG', { weekday: 'short' })}
                        </div>
                        <div className="font-bold text-lg">{d.getDate()}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {d.toLocaleDateString('ar-EG', { month: 'short' })}
                        </div>
                        <div className="mt-2">
                          <Progress value={pct} className="h-1.5" />
                          <div className="text-xs mt-1 font-medium text-primary">{done}/{totalGoals}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* العرض الشهري */}
          {view === 'month' && (
            <Card className="card-islamic">
              <CardHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <Button variant="outline" size="sm" onClick={() => {
                    const d = new Date(selectedDate);
                    d.setMonth(d.getMonth() - 1);
                    setSelectedDate(d);
                  }} className="gap-1">
                    <ChevronRight className="h-4 w-4" />الشهر السابق
                  </Button>
                  <CardTitle className="flex items-center gap-2 justify-center">
                    <Calendar className="h-5 w-5 text-primary" />
                    {selectedDate.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}
                  </CardTitle>
                  <Button variant="outline" size="sm" onClick={() => {
                    const d = new Date(selectedDate);
                    d.setMonth(d.getMonth() + 1);
                    setSelectedDate(d);
                  }} className="gap-1">
                    الشهر التالي<ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {/* ملخص شهري */}
                {(() => {
                  let totalDone = 0; let totalSlots = 0; let perfectDays = 0;
                  monthDates.forEach(d => {
                    const dp = getDayProgress(toDateKey(d));
                    const done = goals.filter(g => dp[g.id]).length;
                    totalDone += done;
                    totalSlots += totalGoals;
                    if (totalGoals > 0 && done === totalGoals) perfectDays++;
                  });
                  const pct = totalSlots > 0 ? Math.round((totalDone / totalSlots) * 100) : 0;
                  return (
                    <div className="grid grid-cols-3 gap-3 mb-5">
                      <div className="text-center p-3 rounded-lg bg-primary/5 border border-primary/20">
                        <div className="text-2xl font-bold text-primary">{pct}%</div>
                        <div className="text-xs text-muted-foreground">نسبة الإنجاز</div>
                      </div>
                      <div className="text-center p-3 rounded-lg bg-primary/5 border border-primary/20">
                        <div className="text-2xl font-bold text-primary">{perfectDays}</div>
                        <div className="text-xs text-muted-foreground">أيام مكتملة</div>
                      </div>
                      <div className="text-center p-3 rounded-lg bg-primary/5 border border-primary/20">
                        <div className="text-2xl font-bold text-primary">{totalDone}</div>
                        <div className="text-xs text-muted-foreground">إجمالي الأهداف المنجزة</div>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-7 gap-1.5">
                  {monthDates.map(d => {
                    const k = toDateKey(d);
                    const dp = getDayProgress(k);
                    const done = goals.filter(g => dp[g.id]).length;
                    const pct = totalGoals > 0 ? Math.round((done / totalGoals) * 100) : 0;
                    const isToday = k === toDateKey(new Date());
                    const tone =
                      pct === 100 ? 'bg-primary text-primary-foreground' :
                      pct >= 50 ? 'bg-primary/30' :
                      pct > 0 ? 'bg-primary/10' : 'bg-muted';
                    return (
                      <button
                        key={k}
                        onClick={() => { setSelectedDate(d); setView('day'); }}
                        className={cn(
                          'aspect-square rounded-md flex flex-col items-center justify-center text-xs hover:ring-2 hover:ring-primary transition-all',
                          tone,
                          isToday && 'ring-2 ring-primary'
                        )}
                        title={`${formatArabicShort(d)} - ${pct}%`}
                      >
                        <span className="font-bold">{d.getDate()}</span>
                        {pct > 0 && <span className="text-[9px] opacity-80">{pct}%</span>}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
          {/* فلاتر العرض — أسفل المحتوى */}
          <div className="flex justify-center pt-2 pb-1">
            <div className="inline-flex rounded-2xl bg-card border border-border shadow-sm p-1 gap-1">
              {([
                { id: 'day', label: 'يومي', icon: '📅' },
                { id: 'week', label: 'أسبوعي', icon: '🗓️' },
                { id: 'month', label: 'شهري', icon: '📆' },
              ] as const).map(t => (
                <button
                  key={t.id}
                  onClick={() => setView(t.id)}
                  className={cn(
                    'px-5 py-2.5 rounded-xl text-sm font-medium transition-all',
                    view === t.id
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  )}
                >
                  <span className="ml-1">{t.icon}</span>{t.label}
                </button>
              ))}
            </div>
          </div>
        </main>

        <footer className="mt-12 text-center text-muted-foreground text-sm">
          <p>﴿ وَأَقِمِ الصَّلَاةَ ۖ إِنَّ الصَّلَاةَ تَنْهَىٰ عَنِ الْفَحْشَاءِ وَالْمُنكَرِ ﴾</p>
          <p className="mt-2">العنكبوت - الآية ٤٥</p>
        </footer>
      </div>

      {/* جدول التصدير المخفي */}
      {exportMode && (
        <div style={{ position: 'fixed', left: '-99999px', top: 0 }}>
          <DailyMuslimExportTable
            ref={exportRef}
            goals={goals}
            dates={exportDates}
            getDayProgress={getDayProgress}
            title={exportTitle}
          />
        </div>
      )}

      {showResetConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" dir="rtl">
          <div className="card-islamic p-6 w-full max-w-sm text-center">
            <div className="inline-flex items-center justify-center p-3 rounded-full bg-destructive/10 mb-4">
              <RotateCcw className="h-6 w-6 text-destructive" />
            </div>
            <h3 className="font-bold text-lg mb-2">إعادة تعيين البيانات</h3>
            <p className="text-muted-foreground text-sm mb-6">
              سيتم مسح جميع بياناتك وإعادة الأهداف الافتراضية. لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex gap-3 justify-center">
              <Button variant="destructive" onClick={confirmReset}>نعم، إعادة تعيين</Button>
              <Button variant="outline" onClick={() => setShowResetConfirm(false)}>إلغاء</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const HafezRow = ({ icon, label, checked, onToggle }: {
  icon: string; label: string; checked: boolean; onToggle: () => void;
}) => (
  <div className={cn(
    'flex items-center gap-3 px-4 py-2.5 transition-colors',
    checked ? 'bg-primary/5' : 'hover:bg-accent/40'
  )}>
    <Checkbox
      checked={checked}
      onCheckedChange={onToggle}
      className="h-4 w-4 cursor-pointer rounded-full shrink-0"
    />
    <span className="text-base shrink-0">{icon}</span>
    <span
      onClick={onToggle}
      className={cn('flex-1 text-sm cursor-pointer leading-snug', checked && 'line-through text-muted-foreground')}
    >
      {label}
    </span>
  </div>
);

export default DailyMuslim;
