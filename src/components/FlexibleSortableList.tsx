import { useState, useMemo, useCallback } from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { surahs, juzs } from '@/data/quranData';
import { GripVertical, Plus, Layers, ChevronDown, ChevronUp, ChevronLeft, Undo2, Combine, CornerDownLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface FlexibleSortableListProps {
  memorizedSurahs: number[];
  memorizedJuzs: number[];
  customOrder: string[];
  onOrderChange: (order: string[]) => void;
  getSurahsInJuz: (juzNumber: number) => number[];
}

// الأجزاء الخمسة الأخيرة (26-30) كثيرة السور: تُعرض كمجموعات يمكن ضمها كاملة أو فردها سورة سورة
const SHORT_JUZ_THRESHOLD = 26;

const getJuzsForSurah = (surahNumber: number): number[] => {
  const surah = surahs.find(s => s.number === surahNumber);
  if (!surah) return [];
  return juzs
    .filter(juz => surah.startPage <= juz.endPage && surah.endPage >= juz.startPage)
    .map(juz => juz.number);
};

const surahName = (n: number) => surahs.find(s => s.number === n)?.arabicName || '';

const getItemName = (id: string) => {
  const portion = id.match(/^surah-(\d+)-juz-(\d+)$/);
  if (portion) return { name: `${surahName(+portion[1])} (جزء ${portion[2]})`, kind: 'portion' as const };
  if (id.startsWith('juz-')) return { name: `الجزء ${id.replace('juz-', '')}`, kind: 'juz' as const };
  return { name: surahName(parseInt(id.replace('surah-', ''))), kind: 'surah' as const };
};

// صف في قائمة الترتيب
const SortableRow = ({
  id, index, total, isAnchor, onSelectAnchor, onMove, onRemove,
}: {
  id: string;
  index: number;
  total: number;
  isAnchor: boolean;
  onSelectAnchor: () => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const { name, kind } = getItemName(id);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-1 rounded-lg border bg-background p-1.5',
        isDragging ? 'z-50 border-primary opacity-60 shadow-lg' : 'border-border',
        isAnchor && 'border-primary ring-2 ring-primary/30',
      )}
    >
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none rounded p-1.5 hover:bg-accent active:cursor-grabbing"
        aria-label="اسحب لتغيير الترتيب"
      >
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </div>

      <button
        type="button"
        onClick={onSelectAnchor}
        className="flex min-w-0 flex-1 items-center gap-2 text-right"
        title="اضغط لجعل الإضافة الجديدة بعد هذا العنصر"
      >
        <span className="w-6 shrink-0 text-xs text-muted-foreground">{index + 1}</span>
        <span className={cn(
          'truncate text-sm',
          kind === 'juz' && 'font-medium text-primary',
          kind === 'portion' && 'text-amber-600 dark:text-amber-400',
        )}>
          {name}
        </span>
        {isAnchor && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-primary" />}
      </button>

      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={index === 0}
        onClick={() => onMove(index - 1)} aria-label="لأعلى">
        <ChevronUp className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={index === total - 1}
        onClick={() => onMove(index + 1)} aria-label="لأسفل">
        <ChevronDown className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive"
        onClick={onRemove} aria-label="إرجاع إلى المتاح" title="إرجاع إلى المتاح">
        <Undo2 className="h-4 w-4" />
      </Button>
    </div>
  );
};

export const FlexibleSortableList = ({
  memorizedSurahs,
  memorizedJuzs,
  customOrder,
  onOrderChange,
  getSurahsInJuz,
}: FlexibleSortableListProps) => {
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  // العنصر الذي تُدرج الإضافات الجديدة بعده (null = في آخر القائمة)
  const [anchor, setAnchor] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const allMemorizedSurahs = useMemo(() => {
    const set = new Set<number>(memorizedSurahs);
    memorizedJuzs.forEach(j => getSurahsInJuz(j).forEach(s => set.add(s)));
    return Array.from(set).sort((a, b) => a - b);
  }, [memorizedSurahs, memorizedJuzs, getSurahsInJuz]);

  const memorizedSet = useMemo(() => new Set(allMemorizedSurahs), [allMemorizedSurahs]);
  const selectedSet = useMemo(() => new Set(customOrder), [customOrder]);

  // الأجزاء القصيرة المحفوظة كاملة (تُحسب من السور، لا تعتمد على اختيار الجزء)
  const shortJuzGroups = useMemo(() => {
    const groups: { juz: number; surahs: number[] }[] = [];
    for (let j = SHORT_JUZ_THRESHOLD; j <= 30; j++) {
      const inJuz = getSurahsInJuz(j);
      if (inJuz.length > 0 && inJuz.every(s => memorizedSet.has(s))) groups.push({ juz: j, surahs: inJuz });
    }
    return groups;
  }, [getSurahsInJuz, memorizedSet]);

  const groupedSurahs = useMemo(() => new Set(shortJuzGroups.flatMap(g => g.surahs)), [shortJuzGroups]);

  // هل السورة (أو كل أجزائها) مختارة؟
  const isSurahTaken = useCallback((n: number) => {
    if (selectedSet.has(`surah-${n}`)) return true;
    const sj = getJuzsForSurah(n);
    if (sj.length > 1 && sj.every(j => selectedSet.has(`surah-${n}-juz-${j}`))) return true;
    return shortJuzGroups.some(g => selectedSet.has(`juz-${g.juz}`) && g.surahs.includes(n));
  }, [selectedSet, shortJuzGroups]);

  // السور المتاحة خارج الأجزاء القصيرة
  const otherSurahs = useMemo(
    () => allMemorizedSurahs.filter(n => !groupedSurahs.has(n) && !isSurahTaken(n)),
    [allMemorizedSurahs, groupedSurahs, isSurahTaken],
  );

  const visibleGroups = useMemo(
    () => shortJuzGroups
      .filter(g => !selectedSet.has(`juz-${g.juz}`))
      // اختيار جزء مجاور لا يُخرج السورة المشتركة (مثل الذاريات بين 26 و27)
      .map(g => ({ ...g, remaining: g.surahs.filter(s => !selectedSet.has(`surah-${s}`)) }))
      .filter(g => g.remaining.length > 0),
    [shortJuzGroups, selectedSet],
  );

  const availableCount = otherSurahs.length + visibleGroups.length;

  // إدراج بعد العنصر المحدد أو في آخر القائمة
  const insertIds = useCallback((ids: string[], removeIds: string[] = []) => {
    const fresh = ids.filter(id => !customOrder.includes(id));
    if (fresh.length === 0 && removeIds.length === 0) return;
    const base = customOrder.filter(id => !removeIds.includes(id));
    const at = anchor && base.includes(anchor) ? base.indexOf(anchor) + 1 : base.length;
    const next = [...base.slice(0, at), ...fresh, ...base.slice(at)];
    onOrderChange(next);
    if (anchor && fresh.length > 0) setAnchor(fresh[fresh.length - 1]);
  }, [customOrder, anchor, onOrderChange]);

  const toggleGroup = (key: string) => setOpenGroups(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // إضافة الجزء كاملاً يزيل سوره المضافة فردياً
  const addWholeJuz = (juz: number, juzSurahs: number[]) =>
    insertIds([`juz-${juz}`], juzSurahs.map(s => `surah-${s}`));

  const addAll = () => {
    const ids: string[] = [];
    visibleGroups.forEach(g => {
      if (g.remaining.length === g.surahs.length) ids.push(`juz-${g.juz}`);
      else g.remaining.forEach(s => ids.push(`surah-${s}`));
    });
    otherSurahs.forEach(n => {
      const sj = getJuzsForSurah(n);
      const portions = sj.map(j => `surah-${n}-juz-${j}`);
      if (sj.length > 1 && portions.some(p => selectedSet.has(p))) ids.push(...portions);
      else ids.push(`surah-${n}`);
    });
    insertIds(ids);
  };

  const removeItem = (id: string) => {
    onOrderChange(customOrder.filter(x => x !== id));
    if (anchor === id) setAnchor(null);
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= customOrder.length) return;
    onOrderChange(arrayMove(customOrder, from, to));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) {
      moveItem(customOrder.indexOf(active.id as string), customOrder.indexOf(over.id as string));
    }
  };

  // أجزاء أُضيفت كل سورها فردياً → يمكن ضمها مرة أخرى
  const mergeableJuzs = shortJuzGroups.filter(g =>
    !selectedSet.has(`juz-${g.juz}`) && g.surahs.every(s => selectedSet.has(`surah-${s}`)));

  const mergeJuz = (juz: number, juzSurahs: number[]) => {
    const ids = juzSurahs.map(s => `surah-${s}`);
    const firstIndex = Math.min(...ids.map(id => customOrder.indexOf(id)));
    const base = customOrder.filter(id => !ids.includes(id));
    const at = customOrder.slice(0, firstIndex).filter(id => !ids.includes(id)).length;
    onOrderChange([...base.slice(0, at), `juz-${juz}`, ...base.slice(at)]);
    if (anchor && ids.includes(anchor)) setAnchor(`juz-${juz}`);
  };

  const addButtonClass = 'flex w-full items-center gap-2 rounded-lg p-2 text-right transition-colors hover:bg-accent/60';

  return (
    <div className="flex flex-col gap-3 md:flex-row" dir="rtl">
      {/* المتاح */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between border-b bg-accent/50 p-3">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Plus className="h-4 w-4" />
            المتاح ({availableCount})
          </h4>
          {availableCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={addAll} className="h-7 text-xs">
              إضافة الكل
            </Button>
          )}
        </div>

        <div className="max-h-72 space-y-1.5 overflow-y-auto p-2 md:max-h-[420px]">
          {availableCount === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {customOrder.length > 0 ? 'تم اختيار كل العناصر ✓' : 'لا توجد سور محفوظة'}
            </p>
          )}

          {/* الأجزاء القصيرة: مجموعة قابلة للطي */}
          {visibleGroups.map(g => {
            const key = `juz-${g.juz}`;
            const isOpen = openGroups.has(key);
            const isWhole = g.remaining.length === g.surahs.length;
            return (
              <div key={key} className="overflow-hidden rounded-lg border border-primary/20">
                <div className="flex items-center gap-1 bg-primary/5 p-1">
                  <button type="button" onClick={() => toggleGroup(key)} className="flex flex-1 items-center gap-2 p-1.5 text-right">
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                    <span className="text-sm font-medium">الجزء {g.juz}</span>
                    <Badge variant="outline" className="text-xs">
                      {isWhole ? `${g.surahs.length} سورة` : `متبقٍ ${g.remaining.length}`}
                    </Badge>
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-xs"
                    onClick={() => isWhole
                      ? addWholeJuz(g.juz, g.surahs)
                      : insertIds(g.remaining.map(s => `surah-${s}`))}
                  >
                    <Plus className="h-3 w-3" />
                    {isWhole ? 'الجزء كاملاً' : 'الباقي'}
                  </Button>
                </div>
                {isOpen && (
                  <div className="grid grid-cols-2 gap-1 border-t p-1.5">
                    {g.remaining.map(s => (
                      <button key={s} type="button" onClick={() => insertIds([`surah-${s}`])}
                        className="flex items-center gap-1 rounded-md p-1.5 text-right text-xs hover:bg-accent">
                        <Plus className="h-3 w-3 text-muted-foreground" />
                        {surahName(s)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* بقية السور */}
          {otherSurahs.map(n => {
            const sj = getJuzsForSurah(n);
            const key = `surah-${n}`;
            const isMulti = sj.length > 1;
            const freePortions = sj.filter(j => !selectedSet.has(`surah-${n}-juz-${j}`));
            const partlyTaken = isMulti && freePortions.length < sj.length;
            const isOpen = openGroups.has(key) || partlyTaken;
            return (
              <div key={key} className="overflow-hidden rounded-lg border">
                <div className="flex items-center gap-1">
                  {partlyTaken ? (
                    <span className="flex-1 p-2 text-sm text-muted-foreground">{surahName(n)} — أجزاء متبقية</span>
                  ) : (
                    <button type="button" onClick={() => insertIds([key])} className={addButtonClass}>
                      <Plus className="h-3 w-3 text-muted-foreground" />
                      <span className="text-sm">{surahName(n)}</span>
                      {isMulti && <Badge variant="outline" className="text-xs">{sj.length} أجزاء</Badge>}
                    </button>
                  )}
                  {isMulti && !partlyTaken && (
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0"
                      onClick={() => toggleGroup(key)} title="اختيار جزء محدد">
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
                {isMulti && isOpen && (
                  <div className="flex flex-wrap gap-1 border-t bg-muted/30 p-2">
                    {freePortions.map(j => (
                      <Button key={j} type="button" variant="outline" size="sm" className="h-7 text-xs"
                        onClick={() => insertIds([`surah-${n}-juz-${j}`])}>
                        جزء {j}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ترتيب المراجعة */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between border-b bg-primary/10 p-3">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="h-4 w-4" />
            ترتيب المراجعة ({customOrder.length})
          </h4>
          {customOrder.length > 0 && (
            <Button type="button" variant="ghost" size="sm"
              onClick={() => { onOrderChange([]); setAnchor(null); }}
              className="h-7 text-xs text-destructive hover:text-destructive">
              إرجاع الكل
            </Button>
          )}
        </div>

        {customOrder.length > 0 && (
          <p className="border-b px-3 py-1.5 text-[11px] text-muted-foreground">
            {anchor
              ? <>الإضافة التالية ستُدرج بعد «{getItemName(anchor).name}» · <button type="button" className="underline" onClick={() => setAnchor(null)}>في آخر القائمة</button></>
              : 'اضغط على اسم عنصر لإدراج الإضافات الجديدة بعده · ↶ لإرجاعه إلى المتاح'}
          </p>
        )}

        {mergeableJuzs.length > 0 && (
          <div className="flex flex-wrap gap-1 border-b p-2">
            {mergeableJuzs.map(g => (
              <Button key={g.juz} type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs"
                onClick={() => mergeJuz(g.juz, g.surahs)}>
                <Combine className="h-3 w-3" />
                ضم سور الجزء {g.juz}
              </Button>
            ))}
          </div>
        )}

        <div className="max-h-96 overflow-y-auto p-2 md:max-h-[420px]">
          {customOrder.length > 0 ? (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={customOrder} strategy={verticalListSortingStrategy}>
                <div className="space-y-1">
                  {customOrder.map((id, index) => (
                    <SortableRow
                      key={id}
                      id={id}
                      index={index}
                      total={customOrder.length}
                      isAnchor={anchor === id}
                      onSelectAnchor={() => setAnchor(anchor === id ? null : id)}
                      onMove={to => moveItem(index, to)}
                      onRemove={() => removeItem(id)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              <Layers className="mx-auto mb-2 h-10 w-10 opacity-50" />
              <p className="text-sm">لم تختر أي عناصر</p>
              <p className="mt-1 text-xs">اضغط على العناصر من قائمة المتاح</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
