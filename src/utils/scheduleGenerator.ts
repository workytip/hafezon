import { UserSettings, DailyTask, VerseRange } from '@/types/schedule';
import { 
  surahs, 
  juzs,
  getSurahByPage,
  getSurahByNumber,
  getJuzByPage,
  getRubByPage,
  getHizbByPage,
  TOTAL_PAGES,
  rubs,
  hizbs,
  getRubByNumber,
  getHizbByNumber,
  TOTAL_RUB,
  TOTAL_HIZB,
  TOTAL_VERSES
} from '@/data/quranData';

const DAY_MS = 24 * 60 * 60 * 1000;
const toDateString = (date: Date): string => date.toISOString().split('T')[0];
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

// عدد أيام الجدول: 30 يوماً على الأقل، ويمتد ليشمل فترة المراجعة المكثفة وأسبوعاً بعدها
export const getScheduleLength = (settings: UserSettings): number => {
  const base = 30;
  const ir = settings.intensiveReview;
  if (!ir || ir.days <= 0) return base;
  const end = daysBetween(settings.startDate, ir.startDate) + ir.days + 7;
  return Math.min(Math.max(base, end), 180);
};

export const generateDailyTasks = (
  settings: UserSettings,
  numberOfDays: number = 30
): DailyTask[] => {
  const tasks: DailyTask[] = [];
  const startDate = new Date(settings.startDate);
  
  const { memorizationUnit, memorizationFrequency } = settings;
  
  // تحديد القيم الابتدائية حسب وحدة القياس
  let currentUnit = memorizationUnit === 'pages' 
    ? settings.currentPageInSurah 
    : memorizationUnit === 'rub' 
    ? settings.currentRubNumber 
    : memorizationUnit === 'hizb'
    ? settings.currentHizbNumber
    : settings.currentVerseNumber;
  
  let currentSurahNumber = settings.currentSurahNumber;
  
  // للآيات: تتبع السورة والآية الحالية للحفظ الجديد
  let currentVerseSurah = settings.currentSurahNumber;
  let currentVerseInSurah = settings.currentVerseNumber;
  
  // المراجعة القريبة: تتبع الموقع الحالي
  let nearReviewCurrentSurah = settings.nearReviewSurahNumber;
  let nearReviewCurrentVerse = settings.nearReviewStartVerse;
  
  // المراجعة البعيدة: تتبع الموقع الحالي
  let farReviewCurrentSurah = settings.farReviewSurahNumber;
  let farReviewCurrentVerse = settings.farReviewStartVerse;
  
  const getMaxUnit = () => {
    switch (memorizationUnit) {
      case 'rub': return TOTAL_RUB;
      case 'hizb': return TOTAL_HIZB;
      case 'verses': return TOTAL_VERSES;
      default: return TOTAL_PAGES;
    }
  };

  const getUnitPages = (unitNumber: number): number[] => {
    if (memorizationUnit === 'rub') {
      const rub = getRubByNumber(unitNumber);
      if (!rub) return [];
      const pages: number[] = [];
      for (let p = rub.startPage; p <= rub.endPage; p++) {
        pages.push(p);
      }
      return pages;
    } else if (memorizationUnit === 'hizb') {
      const hizb = getHizbByNumber(unitNumber);
      if (!hizb) return [];
      const pages: number[] = [];
      for (let p = hizb.startPage; p <= hizb.endPage; p++) {
        pages.push(p);
      }
      return pages;
    } else if (memorizationUnit === 'verses') {
      return [];
    }
    return [unitNumber];
  };

  const getUnitLabel = (unitNumber: number, count: number = 1): string => {
    if (memorizationUnit === 'rub') {
      const rub = getRubByNumber(unitNumber);
      return rub ? `الربع ${unitNumber} (الحزب ${rub.hizbNumber})` : `الربع ${unitNumber}`;
    } else if (memorizationUnit === 'hizb') {
      const hizb = getHizbByNumber(unitNumber);
      return hizb ? `الحزب ${unitNumber} (الجزء ${hizb.juz})` : `الحزب ${unitNumber}`;
    } else if (memorizationUnit === 'verses') {
      return `${count} آية`;
    }
    return count > 1 ? `صفحات ${unitNumber}` : `صفحة ${unitNumber}`;
  };
  
  // دالة لحساب نطاق الآيات للحفظ الجديد
  const calculateVerseRange = (amount: number): VerseRange | undefined => {
    if (memorizationUnit !== 'verses') return undefined;
    
    const surah = getSurahByNumber(currentVerseSurah);
    if (!surah) return undefined;
    
    const startVerse = currentVerseInSurah;
    let endVerse = Math.min(startVerse + amount - 1, surah.totalVerses);
    
    const range: VerseRange = {
      surahNumber: currentVerseSurah,
      surahName: surah.arabicName,
      startVerse,
      endVerse
    };
    
    // تحديث الموقع الحالي
    if (endVerse >= surah.totalVerses) {
      const remainingVerses = amount - (surah.totalVerses - startVerse + 1);
      if (remainingVerses > 0 && currentVerseSurah < 114) {
        currentVerseSurah++;
        currentVerseInSurah = 1 + remainingVerses;
      } else {
        currentVerseSurah++;
        currentVerseInSurah = 1;
      }
    } else {
      currentVerseInSurah = endVerse + 1;
    }
    
    return range;
  };

  // ترتيب المراجعة
  const nearReviewOrder = settings.nearReviewOrder || 'forward';
  const farReviewOrder = settings.farReviewOrder || 'forward';
  
  // السور المحفوظة
  const memorizedSurahs = settings.memorizedSurahs || [];
  // الترتيب المخصص المنفصل لكل نوع مراجعة (strings)
  const nearReviewCustomOrder = settings.nearReviewCustomOrder || [];
  const farReviewCustomOrder = settings.farReviewCustomOrder || [];

  // دالة لتحليل عنصر الترتيب المخصص والحصول على نطاق الصفحات
  const parseCustomOrderItem = (item: string): { surahNumber: number; startPage: number; endPage: number } | null => {
    // جزء كامل: "juz-30"
    if (item.startsWith('juz-')) {
      const juzNum = parseInt(item.replace('juz-', ''));
      const juz = juzs.find(j => j.number === juzNum);
      if (!juz) return null;
      // أول سورة في الجزء
      const firstSurah = surahs.find(s => s.startPage >= juz.startPage && s.startPage <= juz.endPage);
      return {
        surahNumber: firstSurah?.number || 1,
        startPage: juz.startPage,
        endPage: juz.endPage
      };
    }
    
    // سورة مع جزء محدد: "surah-2-juz-3"
    if (item.includes('-juz-')) {
      const match = item.match(/surah-(\d+)-juz-(\d+)/);
      if (match) {
        const surahNum = parseInt(match[1]);
        const juzNum = parseInt(match[2]);
        const surah = getSurahByNumber(surahNum);
        const juz = juzs.find(j => j.number === juzNum);
        if (!surah || !juz) return null;
        // تقاطع صفحات السورة مع الجزء
        const startPage = Math.max(surah.startPage, juz.startPage);
        const endPage = Math.min(surah.endPage, juz.endPage);
        return { surahNumber: surahNum, startPage, endPage };
      }
    }
    
    // جزء من سورة (portion): "surah-2-portion-3" 
    if (item.includes('-portion-')) {
      const match = item.match(/surah-(\d+)-portion-(\d+)/);
      if (match) {
        const surahNum = parseInt(match[1]);
        const juzNum = parseInt(match[2]);
        const surah = getSurahByNumber(surahNum);
        const juz = juzs.find(j => j.number === juzNum);
        if (!surah || !juz) return null;
        const startPage = Math.max(surah.startPage, juz.startPage);
        const endPage = Math.min(surah.endPage, juz.endPage);
        return { surahNumber: surahNum, startPage, endPage };
      }
    }
    
    // سورة كاملة: "surah-2" أو رقم فقط "2"
    const surahMatch = item.match(/surah-(\d+)/) || item.match(/^(\d+)$/);
    if (surahMatch) {
      const surahNum = parseInt(surahMatch[1]);
      const surah = getSurahByNumber(surahNum);
      if (!surah) return null;
      return { surahNumber: surahNum, startPage: surah.startPage, endPage: surah.endPage };
    }
    
    return null;
  };

  // دالة للحصول على العنصر التالي في الترتيب المخصص
  const getNextCustomItem = (
    currentItem: string,
    customList: string[]
  ): string | null => {
    if (customList.length === 0) return null;
    const currentIndex = customList.indexOf(currentItem);
    if (currentIndex !== -1 && currentIndex < customList.length - 1) {
      return customList[currentIndex + 1];
    }
    // العودة للأول
    return customList[0];
  };

  // تتبع العنصر الحالي في الترتيب المخصص
  let nearCurrentCustomItem = nearReviewCustomOrder[0] || '';
  let farCurrentCustomItem = farReviewCustomOrder[0] || '';

  // دالة للحصول على السورة التالية حسب الترتيب (للترتيب غير المخصص)
  const getNextSurah = (
    currentSurah: number, 
    order: 'forward' | 'backward' | 'custom'
  ): number => {
    // مع سور محفوظة محددة: لا ننتقل إلا إلى سورة محفوظة (ونعود لأولها بعد آخرها)
    if (memorizedSurahs.length > 0) {
      const sorted = [...memorizedSurahs].sort((a, b) => a - b);
      if (order === 'backward') {
        const prev = [...sorted].reverse().find(n => n < currentSurah);
        return prev ?? sorted[sorted.length - 1];
      }
      return sorted.find(n => n > currentSurah) ?? sorted[0];
    }
    if (order === 'backward') {
      return currentSurah > 1 ? currentSurah - 1 : 114;
    }
    return currentSurah < 114 ? currentSurah + 1 : 1;
  };

  // نقطة بداية المراجعة البعيدة يجب أن تكون سورة محفوظة
  if (memorizedSurahs.length > 0 && !memorizedSurahs.includes(farReviewCurrentSurah)) {
    farReviewCurrentSurah = getNextSurah(farReviewCurrentSurah, farReviewOrder === 'backward' ? 'backward' : 'forward');
  }

  // دالة لحساب نطاق المراجعة القريبة
  const calculateNearReviewRange = (amount: number): VerseRange | undefined => {
    // للترتيب المخصص: نستخدم بيانات العنصر الحالي
    if (nearReviewOrder === 'custom' && nearCurrentCustomItem) {
      const itemData = parseCustomOrderItem(nearCurrentCustomItem);
      if (itemData) {
        const surah = getSurahByNumber(itemData.surahNumber);
        if (!surah) return undefined;
        
        // حساب الصفحات النسبية داخل هذا الجزء
        const totalPagesInPortion = itemData.endPage - itemData.startPage + 1;
        const relativeStartPage = itemData.startPage + nearReviewCurrentVerse - 1;
        const relativeEndPage = Math.min(relativeStartPage + amount - 1, itemData.endPage);
        
        const range: VerseRange = {
          surahNumber: itemData.surahNumber,
          surahName: surah.arabicName,
          startVerse: relativeStartPage - itemData.startPage + 1, // موقع نسبي للعرض
          endVerse: relativeEndPage - itemData.startPage + 1
        };
        
        // إذا وصلنا لنهاية هذا الجزء
        if (relativeEndPage >= itemData.endPage) {
          const nextItem = getNextCustomItem(nearCurrentCustomItem, nearReviewCustomOrder);
          if (nextItem) {
            nearCurrentCustomItem = nextItem;
            nearReviewCurrentVerse = 1;
            // تحديث السورة الحالية من العنصر الجديد
            const nextData = parseCustomOrderItem(nextItem);
            if (nextData) {
              nearReviewCurrentSurah = nextData.surahNumber;
            }
          }
        } else {
          nearReviewCurrentVerse = relativeEndPage - itemData.startPage + 2;
        }
        
        // إرجاع النطاق بالصفحات الفعلية
        return {
          ...range,
          startVerse: relativeStartPage,
          endVerse: relativeEndPage
        };
      }
    }
    
    // للترتيب العادي (forward/backward)
    const surah = getSurahByNumber(nearReviewCurrentSurah);
    if (!surah) return undefined;
    
    const startVerse = nearReviewCurrentVerse;
    const maxVerse = memorizationUnit === 'verses' ? surah.totalVerses : surah.totalPages;
    let endVerse = Math.min(startVerse + amount - 1, maxVerse);
    
    const range: VerseRange = {
      surahNumber: nearReviewCurrentSurah,
      surahName: surah.arabicName,
      startVerse,
      endVerse
    };
    
    // تحديث الموقع الحالي للمراجعة القريبة
    if (endVerse >= maxVerse) {
      nearReviewCurrentSurah = getNextSurah(nearReviewCurrentSurah, nearReviewOrder);
      nearReviewCurrentVerse = 1;
    } else {
      nearReviewCurrentVerse = endVerse + 1;
    }
    
    return range;
  };

  // دالة لحساب نطاق المراجعة البعيدة
  const calculateFarReviewRange = (amount: number): VerseRange | undefined => {
    // للترتيب المخصص: نستخدم بيانات العنصر الحالي
    if (farReviewOrder === 'custom' && farCurrentCustomItem) {
      const itemData = parseCustomOrderItem(farCurrentCustomItem);
      if (itemData) {
        const surah = getSurahByNumber(itemData.surahNumber);
        if (!surah) return undefined;
        
        // حساب الصفحات النسبية داخل هذا الجزء
        const totalPagesInPortion = itemData.endPage - itemData.startPage + 1;
        const relativeStartPage = itemData.startPage + farReviewCurrentVerse - 1;
        const relativeEndPage = Math.min(relativeStartPage + amount - 1, itemData.endPage);
        
        const range: VerseRange = {
          surahNumber: itemData.surahNumber,
          surahName: surah.arabicName,
          startVerse: relativeStartPage - itemData.startPage + 1,
          endVerse: relativeEndPage - itemData.startPage + 1
        };
        
        // إذا وصلنا لنهاية هذا الجزء
        if (relativeEndPage >= itemData.endPage) {
          const nextItem = getNextCustomItem(farCurrentCustomItem, farReviewCustomOrder);
          if (nextItem) {
            farCurrentCustomItem = nextItem;
            farReviewCurrentVerse = 1;
            const nextData = parseCustomOrderItem(nextItem);
            if (nextData) {
              farReviewCurrentSurah = nextData.surahNumber;
            }
          }
        } else {
          farReviewCurrentVerse = relativeEndPage - itemData.startPage + 2;
        }
        
        // إرجاع النطاق بالصفحات الفعلية
        return {
          ...range,
          startVerse: relativeStartPage,
          endVerse: relativeEndPage
        };
      }
    }
    
    // للترتيب العادي (forward/backward)
    const surah = getSurahByNumber(farReviewCurrentSurah);
    if (!surah) return undefined;

    const startVerse = farReviewCurrentVerse;
    const maxVerse = memorizationUnit === 'verses' ? surah.totalVerses : surah.totalPages;
    let endVerse = Math.min(startVerse + amount - 1, maxVerse);

    // لغير الآيات: نعرض أرقام الصفحات الفعلية في المصحف بدل الترقيم داخل السورة
    const toAbsolute = memorizationUnit === 'verses' ? 0 : surah.startPage - 1;
    const range: VerseRange = {
      surahNumber: farReviewCurrentSurah,
      surahName: surah.arabicName,
      startVerse: startVerse + toAbsolute,
      endVerse: endVerse + toAbsolute
    };
    
    // تحديث الموقع الحالي للمراجعة البعيدة
    if (endVerse >= maxVerse) {
      farReviewCurrentSurah = getNextSurah(farReviewCurrentSurah, farReviewOrder);
      farReviewCurrentVerse = 1;
    } else {
      farReviewCurrentVerse = endVerse + 1;
    }
    
    return range;
  };
  
  // حساب معدل الحفظ
  const isWeekly = memorizationFrequency === 'weekly';
  const weeklyAmount = settings.dailyNewMemorization;
  const customMemDays = settings.memorizationDays;

  const getMemorizationDays = (dayOfWeek: number): boolean => {
    if (customMemDays && customMemDays.length > 0) return customMemDays.includes(dayOfWeek);
    if (!isWeekly) return true;
    return dayOfWeek === 0 || dayOfWeek === 6;
  };
  
  let weeklyAccumulated = 0;

  // تاريخ الأيام المحفوظة للمراجعة الديناميكية
  type DayEntry = { pages: number[]; units: number[]; verseRange?: VerseRange };
  const dayHistory: DayEntry[] = [];
  const hasMemoizedSurahs = memorizedSurahs.length > 0;

  const buildRangeFromHistory = (entry: DayEntry | undefined): VerseRange | undefined => {
    if (!entry) return undefined;
    if (memorizationUnit === 'verses') return entry.verseRange;
    if (memorizationUnit === 'pages' && entry.pages.length > 0) {
      const surah = getSurahByPage(entry.pages[0]);
      if (!surah) return undefined;
      return { surahNumber: surah.number, surahName: surah.arabicName, startVerse: entry.pages[0], endVerse: entry.pages[entry.pages.length - 1] };
    }
    if ((memorizationUnit === 'rub' || memorizationUnit === 'hizb') && entry.units.length > 0) {
      const pages = getUnitPages(entry.units[0]);
      if (pages.length === 0) return undefined;
      const surah = getSurahByPage(pages[0]);
      if (!surah) return undefined;
      return { surahNumber: surah.number, surahName: surah.arabicName, startVerse: pages[0], endVerse: pages[pages.length - 1] };
    }
    return undefined;
  };

  const getPageFractionLabel = (page: number, amount: number, surahName: string): string => {
    const s = surahName ? ` (${surahName})` : '';
    if (amount === 0.5) return `نصف الصفحة ${page}${s}`;
    if (amount === 0.25) return `ربع الصفحة ${page}${s}`;
    if (amount === 0.75) return `ثلاثة أرباع الصفحة ${page}${s}`;
    return `جزء من الصفحة ${page}${s}`;
  };

  // ===== أدوات المراجعة بالوحدات (صفحات / أرباع / أحزاب) =====
  const isUnitBased = memorizationUnit !== 'verses';

  const pageToUnit = (page: number): number => {
    if (memorizationUnit === 'rub') return getRubByPage(page)?.number || 1;
    if (memorizationUnit === 'hizb') return getHizbByPage(page)?.number || 1;
    return page;
  };

  // اسم السورة (أو السورتين) لنطاق صفحات — الصفحة قد تجمع آخر سورة وأول التالية
  const surahLabelForPages = (startPage: number, endPage: number, minSurah = 1): string => {
    const all = surahs.filter(s => s.startPage <= endPage && s.endPage >= startPage);
    const filtered = all.filter(s => s.number >= minSurah);
    const inRange = filtered.length > 0 ? filtered : all;
    if (inRange.length === 0) return '';
    if (inRange.length === 1) return inRange[0].arabicName;
    return `${inRange[0].arabicName} - ${inRange[inRange.length - 1].arabicName}`;
  };

  // تحويل قائمة وحدات متتالية إلى نطاق صفحات
  const rangeFromUnits = (units: number[]): VerseRange | undefined => {
    if (units.length === 0) return undefined;
    const startPage = getUnitPages(units[0])[0];
    const lastPages = getUnitPages(units[units.length - 1]);
    const endPage = lastPages[lastPages.length - 1];
    if (!startPage || !endPage) return undefined;
    return {
      surahNumber: getSurahByPage(startPage)?.number || 1,
      surahName: surahLabelForPages(startPage, endPage),
      startVerse: startPage,
      endVerse: endPage,
    };
  };

  const pagesOfRange = (range?: VerseRange): number[] => {
    if (!range || !isUnitBased) return [];
    const pages: number[] = [];
    for (let p = range.startVerse; p <= range.endVerse; p++) pages.push(p);
    return pages;
  };

  const juzOfRange = (range?: VerseRange): number => {
    if (!range) return 0;
    const page = isUnitBased ? range.startVerse : (getSurahByNumber(range.surahNumber)?.startPage || 1);
    return getJuzByPage(page)?.number || 0;
  };

  // اتجاه الحفظ: نفس القاعدة المستخدمة في الإعداد السريع (من جزء عمّ = من النهاية)
  const isFromEnd = settings.currentSurahNumber >= 78;
  const hasPriorMemorization = (settings.currentMemorizedPages || 0) > 0;
  const startUnit = currentUnit;
  const currentSurahData = getSurahByNumber(settings.currentSurahNumber);
  // الحفظ الجديد يتقدم من السورة المختارة، فلا نذكر ما قبلها في الصفحة المشتركة
  const newMemMinSurah = isFromEnd ? 1 : settings.currentSurahNumber;

  // المراجعة القريبة = آخر N وحدة محفوظة قبل اليوم (من الحفظ السابق ثم الجديد)
  // نبدأ بالوحدات المحفوظة قبل نقطة البداية حتى لا تكون المراجعة فارغة في الأيام الأولى
  const recentUnits: number[] = [];
  // صفحات السور المحفوظة المحددة (الإعداد المخصص)
  const memorizedSurahPages = new Set<number>();
  memorizedSurahs.forEach(n => {
    const s = getSurahByNumber(n);
    if (s) for (let p = s.startPage; p <= s.endPage; p++) memorizedSurahPages.add(p);
  });
  if (isUnitBased && hasMemoizedSurahs) {
    // نأخذ فقط الوحدات المحفوظة فعلاً قبل نقطة البداية، لا كل ما قبلها
    const lookBack = Math.ceil(Math.max(settings.dailyNearReview, 1) * 2);
    const inCurrentSurah = (page: number) =>
      !!currentSurahData && page >= currentSurahData.startPage;
    for (let u = startUnit - 1; u >= 1 && recentUnits.length < lookBack; u--) {
      const page = getUnitPages(u)[0];
      if (!page) continue;
      if (memorizedSurahPages.has(page) || inCurrentSurah(page)) recentUnits.unshift(u);
      else if (recentUnits.length > 0) break; // نتوقف عند أول فجوة غير محفوظة
    }
  } else if (isUnitBased) {
    const lowerBound = hasPriorMemorization && !isFromEnd
      ? 1
      : pageToUnit(currentSurahData?.startPage || startUnit);
    const lookBack = Math.ceil(Math.max(settings.dailyNearReview, 1) * 2);
    for (let u = Math.max(lowerBound, startUnit - lookBack); u < startUnit; u++) {
      recentUnits.push(u);
    }
  }

  // المراجعة البعيدة للحفظ السابق (الإعداد السريع): دورة على نطاق المحفوظ سابقاً
  let farRegion: { start: number; end: number } | null = null;
  if (isUnitBased && !hasMemoizedSurahs && hasPriorMemorization && settings.dailyFarReview > 0) {
    const farSurah = getSurahByNumber(settings.farReviewSurahNumber);
    if (isFromEnd) {
      // المحفوظ سابقاً يقع بعد السورة الحالية
      const afterCurrent = getSurahByNumber(settings.currentSurahNumber + 1);
      const startPage = farSurah && currentSurahData && farSurah.number > currentSurahData.number
        ? farSurah.startPage
        : afterCurrent?.startPage;
      if (startPage) farRegion = { start: pageToUnit(startPage), end: getMaxUnit() };
    } else {
      // المحفوظ سابقاً يقع قبل نقطة البداية
      const startPage = farSurah && farSurah.startPage < (getUnitPages(startUnit)[0] || 1) ? farSurah.startPage : 1;
      farRegion = { start: pageToUnit(startPage), end: startUnit - 1 };
    }
    if (farRegion && farRegion.end < farRegion.start) farRegion = null;
  }
  let farPointer = farRegion?.start || 0;

  const nextFarRegionRange = (amount: number): VerseRange | undefined => {
    if (!farRegion || amount <= 0) return undefined;
    const count = Math.max(1, Math.ceil(amount));
    const units: number[] = [];
    for (let u = farPointer; u <= Math.min(farPointer + count - 1, farRegion.end); u++) units.push(u);
    const last = units[units.length - 1];
    farPointer = last >= farRegion.end ? farRegion.start : last + 1;
    return rangeFromUnits(units);
  };

  // ===== دورة على قائمة مقاطع (سور / أجزاء) بالترتيب =====
  // كل يوم نأخذ المقدار من المقطع الحالي فقط حتى ينتهي، ثم ننتقل للمقطع التالي، وبعد الأخير نعود للأول
  type Segment = { start: number; end: number; label?: string };
  const createCycler = (segments: Segment[], startIndex = 0) => {
    let idx = segments.length > 0 ? Math.min(Math.max(startIndex, 0), segments.length - 1) : 0;
    let pos = segments[idx]?.start ?? 0;
    return (amount: number): VerseRange | undefined => {
      if (segments.length === 0 || amount <= 0) return undefined;
      const seg = segments[idx];
      const start = pos;
      const end = Math.min(seg.end, start + Math.max(1, Math.ceil(amount)) - 1);
      if (end >= seg.end) {
        idx = (idx + 1) % segments.length;
        pos = segments[idx].start;
      } else {
        pos = end + 1;
      }
      return {
        surahNumber: getSurahByPage(start)?.number || 1,
        surahName: seg.label || surahLabelForPages(start, end),
        startVerse: start,
        endVerse: end,
      };
    };
  };

  const segmentsFromCustomOrder = (items: string[]): Segment[] =>
    items.flatMap(item => {
      const data = parseCustomOrderItem(item);
      if (!data || data.endPage < data.startPage) return [];
      const label = item.startsWith('juz-') ? undefined : getSurahByNumber(data.surahNumber)?.arabicName;
      return [{ start: data.startPage, end: data.endPage, label }];
    });

  // المراجعة البعيدة مع سور محفوظة محددة (صفحات / أرباع / أحزاب)
  let farCycler: ((amount: number) => VerseRange | undefined) | null = null;
  if (isUnitBased && hasMemoizedSurahs) {
    if (farReviewOrder === 'custom' && farReviewCustomOrder.length > 0) {
      farCycler = createCycler(segmentsFromCustomOrder(farReviewCustomOrder));
    } else {
      const sorted = [...memorizedSurahs].sort((a, b) => a - b);
      const ordered = farReviewOrder === 'backward' ? sorted.reverse() : sorted;
      const segments = ordered.flatMap(n => {
        const s = getSurahByNumber(n);
        return s ? [{ start: s.startPage, end: s.endPage, label: s.arabicName }] : [];
      });
      const startIndex = Math.max(0, ordered.findIndex(n =>
        farReviewOrder === 'backward' ? n <= settings.farReviewSurahNumber : n >= settings.farReviewSurahNumber));
      farCycler = createCycler(segments, startIndex);
    }
  }

  // المراجعة القريبة المخصصة: بالإضافة لآخر المحفوظ الجديد، نراجع من قائمة السور المختارة بالترتيب
  const nearListCycler = isUnitBased && nearReviewOrder === 'custom' && nearReviewCustomOrder.length > 0
    ? createCycler(segmentsFromCustomOrder(nearReviewCustomOrder))
    : null;
  const nearListDaily = settings.dailyNearListReview ?? settings.dailyNearReview;

  // ===== فترة المراجعة المكثفة =====
  const intensive = settings.intensiveReview && settings.intensiveReview.days > 0
    ? settings.intensiveReview
    : undefined;

  // ترتيب اليوم داخل الفترة (يبدأ من 0)، أو -1 إن كان خارجها
  const intensiveDayIndex = (date: Date): number => {
    if (!intensive) return -1;
    const diff = daysBetween(intensive.startDate, toDateString(date));
    return diff >= 0 && diff < intensive.days ? diff : -1;
  };

  const isMemorizationDate = (date: Date): boolean =>
    getMemorizationDays(date.getDay()) && intensiveDayIndex(date) === -1;

  // كل الصفحات المحفوظة حتى الآن (السابق + الجديد) — تُقسَّم على أيام الفترة المكثفة
  const memorizedPages = new Set<number>();
  const addPageRange = (from: number, to: number) => {
    for (let p = Math.max(1, from); p <= Math.min(TOTAL_PAGES, to); p++) memorizedPages.add(p);
  };
  const planStartPage = isUnitBased
    ? (getUnitPages(startUnit)[0] || 1)
    : (currentSurahData?.startPage || 1);
  if (hasMemoizedSurahs) {
    memorizedSurahs.forEach(n => {
      const s = getSurahByNumber(n);
      if (s) addPageRange(s.startPage, s.endPage);
    });
  } else if (hasPriorMemorization) {
    if (isFromEnd) {
      const next = getSurahByNumber(settings.currentSurahNumber + 1);
      if (next) addPageRange(next.startPage, TOTAL_PAGES);
    } else {
      addPageRange(1, planStartPage - 1);
    }
  }
  // ما سبق موضع البداية داخل السورة الحالية
  if (currentSurahData) addPageRange(currentSurahData.startPage, planStartPage - 1);

  const pageOfVerse = (surahNumber: number, verse: number): number => {
    const s = getSurahByNumber(surahNumber);
    if (!s) return 1;
    return s.startPage + Math.floor(((verse - 1) / s.totalVerses) * s.totalPages);
  };

  let intensivePlan: number[][] | null = null;
  const buildIntensivePlan = (days: number): number[][] => {
    const all = [...memorizedPages].sort((a, b) => a - b);
    const plan: number[][] = [];
    for (let i = 0; i < days; i++) {
      if (all.length === 0) plan.push([]);
      else if (all.length >= days) {
        plan.push(all.slice(Math.floor((i * all.length) / days), Math.floor(((i + 1) * all.length) / days)));
      } else {
        // المحفوظ أقل من عدد الأيام: صفحة يومياً مع التكرار
        plan.push([all[i % all.length]]);
      }
    }
    return plan;
  };

  // "ص1-20، ص25-30" للصفحات غير المتصلة
  const formatPageRuns = (pages: number[]): string => {
    const runs: [number, number][] = [];
    pages.forEach(p => {
      const last = runs[runs.length - 1];
      if (last && p === last[1] + 1) last[1] = p;
      else runs.push([p, p]);
    });
    return runs.map(([a, b]) => (a === b ? `ص${a}` : `ص${a}-${b}`)).join('، ');
  };

  // عدد أيام الحفظ في الأيام السبعة التالية (للتحضير الأسبوعي)
  const countMemorizationDaysAfter = (date: Date): number => {
    let count = 0;
    for (let i = 1; i <= 7; i++) {
      const d = new Date(date);
      d.setDate(d.getDate() + i);
      if (isMemorizationDate(d)) count++;
    }
    return count;
  };

  for (let day = 0; day < numberOfDays; day++) {
    const taskDate = new Date(startDate);
    taskDate.setDate(taskDate.getDate() + day);
    const dayOfWeek = taskDate.getDay();
    const intensiveIndex = intensiveDayIndex(taskDate);
    const isIntensiveDay = intensiveIndex >= 0;
    const isMemorizationDay = !isIntensiveDay && getMemorizationDays(dayOfWeek);
    
    // الحفظ الجديد
    const newMemPages: number[] = [];
    let newMemUnits: number[] = [];
    let newMemVerseRange: VerseRange | undefined = undefined;
    const unitAtStartOfDay = currentUnit;

    let dailyAmount: number;

    if (!isMemorizationDay) {
      dailyAmount = 0;
    } else if (isWeekly) {
      dailyAmount = Math.ceil(weeklyAmount / 2);
    } else {
      dailyAmount = settings.dailyNewMemorization;
    }
    
    const isDecimal = dailyAmount % 1 !== 0;
    
    if (dailyAmount > 0) {
      if (memorizationUnit === 'verses') {
        newMemVerseRange = calculateVerseRange(dailyAmount);
      } else if (memorizationUnit === 'pages' && isDecimal) {
        weeklyAccumulated += dailyAmount;
        const pagesToAdd = Math.floor(weeklyAccumulated);
        weeklyAccumulated -= pagesToAdd;
        
        for (let i = 0; i < pagesToAdd; i++) {
          if (currentUnit <= getMaxUnit()) {
            const pages = getUnitPages(currentUnit);
            newMemPages.push(...pages);
            newMemUnits.push(currentUnit);
            currentUnit++;
          }
        }
      } else {
        for (let i = 0; i < Math.ceil(dailyAmount); i++) {
          if (currentUnit <= getMaxUnit()) {
            const pages = getUnitPages(currentUnit);
            newMemPages.push(...pages);
            newMemUnits.push(currentUnit);
            currentUnit++;
          }
        }
      }
    }
    
    // تسجيل الحفظ في تاريخ الأيام (قبل حساب المراجعات)
    dayHistory.push({ pages: [...newMemPages], units: [...newMemUnits], verseRange: newMemVerseRange });

    // تُبنى خطة الفترة المكثفة في أول أيامها من كل المحفوظ حتى تلك اللحظة
    if (isIntensiveDay && !intensivePlan && intensive) {
      intensivePlan = buildIntensivePlan(intensive.days);
    }

    // المراجعة القريبة: اليوم الأول لا توجد، ومن اليوم الثاني نراجع ما حُفظ أمس
    // تحجيم ذكي: إذا كان الحفظ اليومي ضئيلاً، يكون قدر المراجعة مساوياً له
    const smartNearReview = settings.dailyNearReview === 0 ? 0
      : settings.dailyNewMemorization < 1 ? settings.dailyNewMemorization
      : settings.dailyNearReview;
    // أيام الراحة (مراجعة فقط): يتضاعف قدر المراجعة لاستغلال الوقت
    const isRestDay = !isMemorizationDay;
    const nearReviewAmount = isRestDay ? smartNearReview * 2 : smartNearReview;
    let nearReviewRange: VerseRange | undefined;
    if (nearReviewAmount <= 0 || isIntensiveDay) {
      nearReviewRange = undefined;
    } else if (isUnitBased) {
      // آخر N وحدة محفوظة قبل اليوم (أيام الراحة لا تقطع المراجعة)
      const count = Math.max(1, Math.ceil(nearReviewAmount));
      nearReviewRange = rangeFromUnits(recentUnits.slice(-count));
    } else {
      // الآيات: آخر يوم فيه حفظ قبل اليوم
      const lastEntry = [...dayHistory.slice(0, day)].reverse().find(e => e.verseRange);
      nearReviewRange = buildRangeFromHistory(lastEntry);
    }
    const nearListRange = nearListCycler && !isIntensiveDay
      ? nearListCycler(isRestDay ? nearListDaily * 2 : nearListDaily)
      : undefined;
    // نضيف حفظ اليوم بعد حساب المراجعة حتى تُراجَع من الغد
    recentUnits.push(...newMemUnits);
    newMemPages.forEach(p => memorizedPages.add(p));
    if (newMemVerseRange) {
      addPageRange(
        pageOfVerse(newMemVerseRange.surahNumber, newMemVerseRange.startVerse),
        pageOfVerse(newMemVerseRange.surahNumber, newMemVerseRange.endVerse),
      );
    }

    // المراجعة البعيدة
    const farReviewAmount = isRestDay
      ? settings.dailyFarReview * 2
      : settings.dailyFarReview;
    // مع حفظ سابق: دورة على المحفوظ سابقاً. بدونه: من اليوم الثامن نراجع محفوظ قبل 7 أيام
    const farReviewRange = isIntensiveDay
      ? undefined
      : hasMemoizedSurahs
      ? (farCycler ? farCycler(farReviewAmount) : calculateFarReviewRange(farReviewAmount))
      : farRegion
      ? nextFarRegionRange(farReviewAmount)
      : (day >= 7 && farReviewAmount > 0 ? buildRangeFromHistory(dayHistory[day - 7]) : undefined);

    // التحضير للغد
    const prepPages: number[] = [];
    const prepAmount = (isWeekly && !customMemDays) ? Math.ceil(weeklyAmount / 2) : settings.dailyNewMemorization;
    for (let i = 0; i < prepAmount; i++) {
      const prepUnit = currentUnit + i;
      if (prepUnit <= getMaxUnit()) {
        const pages = getUnitPages(prepUnit);
        prepPages.push(...pages);
      }
    }

    // التحضير الأسبوعي - حساب النطاق للأسبوع القادم
    // نحسب أيام الحفظ الفعلية فقط (بدون أيام الراحة)
    const memDaysAhead = countMemorizationDaysAfter(taskDate);
    const weeklyPrepAmount = Math.max(1, Math.ceil(
      (isWeekly && !customMemDays ? weeklyAmount : settings.dailyNewMemorization * memDaysAhead)
    ));
    const weeklyPrepStartUnit = currentUnit;
    const weeklyPrepEndUnit = Math.min(currentUnit + weeklyPrepAmount - 1, getMaxUnit());
    const weeklyPrepStartPage = memorizationUnit === 'pages' ? weeklyPrepStartUnit : (getUnitPages(weeklyPrepStartUnit)[0] || 1);
    const weeklyPrepEndPage = memorizationUnit === 'pages' ? weeklyPrepEndUnit : (getUnitPages(weeklyPrepEndUnit).pop() || 1);
    const weeklyPrepStartSurah = getSurahByPage(weeklyPrepStartPage);
    const weeklyPrepEndSurah = getSurahByPage(weeklyPrepEndPage);
    
    const newMemSurah = newMemPages.length > 0 ? getSurahByPage(newMemPages[0]) : getSurahByPage(unitAtStartOfDay);
    const currentSurah = getSurahByNumber(currentSurahNumber);
    
    const formatUnitsRange = (units: number[]): string => {
      if (units.length === 0) return '';
      if (units.length === 1) return getUnitLabel(units[0]);
      return `${getUnitLabel(units[0])} إلى ${getUnitLabel(units[units.length - 1])}`;
    };

    const isReviewOnlyDay = !isMemorizationDay;

    // تنسيق وصف الآيات
    const formatVerseRangeLabel = (range?: VerseRange): string => {
      if (!range) return '';
      if (memorizationUnit === 'verses') {
        return `سورة ${range.surahName} آية ${range.startVerse}-${range.endVerse}`;
      }
      return `سورة ${range.surahName} صفحة ${range.startVerse}-${range.endVerse}`;
    };

    const getUnitLabelPlural = () => {
      switch (memorizationUnit) {
        case 'rub': return 'أرباع';
        case 'hizb': return 'أحزاب';
        case 'verses': return 'آيات';
        default: return 'صفحات';
      }
    };

    const task: DailyTask = {
      date: taskDate.toISOString().split('T')[0],
      dayNumber: day + 1,
      newMemorization: {
        surahName: isReviewOnlyDay
          ? ''
          : memorizationUnit === 'verses'
          ? (newMemVerseRange?.surahName || currentSurah?.arabicName || '')
          : memorizationUnit === 'pages' && newMemPages.length > 0
          ? surahLabelForPages(newMemPages[0], newMemPages[newMemPages.length - 1], newMemMinSurah)
          : (newMemSurah?.arabicName || currentSurah?.arabicName || ''),
        pages: newMemPages,
        unitLabel: isReviewOnlyDay
          ? 'يوم راحة — لا حفظ جديد'
          : memorizationUnit === 'verses'
          ? formatVerseRangeLabel(newMemVerseRange)
          : memorizationUnit === 'pages' && newMemPages.length > 0
          ? (isDecimal
              ? getPageFractionLabel(newMemPages[0], dailyAmount, newMemSurah?.arabicName || '')
              : `ص${newMemPages[0]}${newMemPages.length > 1 ? `-${newMemPages[newMemPages.length - 1]}` : ''} (${surahLabelForPages(newMemPages[0], newMemPages[newMemPages.length - 1], newMemMinSurah)})`)
          : memorizationUnit === 'pages' && isDecimal && dailyAmount > 0
          ? getPageFractionLabel(unitAtStartOfDay, dailyAmount, newMemSurah?.arabicName || '')
          : formatUnitsRange(newMemUnits),
        description: isReviewOnlyDay
          ? 'يوم راحة من الحفظ الجديد — ركّز على المراجعة'
          : memorizationUnit === 'verses'
          ? newMemVerseRange
            ? `حفظ ${newMemVerseRange.endVerse - newMemVerseRange.startVerse + 1} آيات من سورة ${newMemVerseRange.surahName}`
            : 'لا يوجد حفظ'
          : memorizationUnit === 'pages'
            ? newMemPages.length > 0
              ? `حفظ ${isDecimal ? (dailyAmount === 0.5 ? 'نصف صفحة' : dailyAmount === 0.25 ? 'ربع صفحة' : 'جزء من صفحة') + ' ' : 'صفحة '}${newMemPages[0]} - سورة ${newMemSurah?.arabicName || ''}`
              : isDecimal
              ? `حفظ ${dailyAmount === 0.5 ? 'نصف' : dailyAmount === 0.25 ? 'ربع' : 'جزء من'} صفحة ${unitAtStartOfDay} - سورة ${newMemSurah?.arabicName || ''}`
              : 'لا يوجد حفظ'
            : `حفظ ${newMemUnits.length} ${memorizationUnit === 'rub' ? 'ربع' : 'حزب'}`,
        verseRange: newMemVerseRange,
      },
      nearReview: {
        surahName: nearReviewRange?.surahName || '',
        pages: pagesOfRange(nearReviewRange),
        unitLabel: nearReviewRange
          ? (memorizationUnit === 'pages' && nearReviewAmount > 0 && nearReviewAmount < 1
              ? getPageFractionLabel(nearReviewRange.startVerse, nearReviewAmount, nearReviewRange.surahName)
              : memorizationUnit === 'pages'
              ? `ص${nearReviewRange.startVerse}${nearReviewRange.endVerse !== nearReviewRange.startVerse ? `-${nearReviewRange.endVerse}` : ''} (${nearReviewRange.surahName})`
              : formatVerseRangeLabel(nearReviewRange))
          : '',
        description: nearReviewRange
          ? memorizationUnit === 'pages'
            ? `مراجعة قريبة: ${smartNearReview < 1 ? (smartNearReview === 0.5 ? `نصف الصفحة ${nearReviewRange.startVerse}` : `ربع الصفحة ${nearReviewRange.startVerse}`) : `صفحة ${nearReviewRange.startVerse}${nearReviewRange.endVerse !== nearReviewRange.startVerse ? `-${nearReviewRange.endVerse}` : ''}`} - سورة ${nearReviewRange.surahName}`
            : memorizationUnit === 'verses'
            ? `مراجعة قريبة: سورة ${nearReviewRange.surahName} آية ${nearReviewRange.startVerse}-${nearReviewRange.endVerse}`
            : `مراجعة قريبة: ${nearReviewAmount} ${getUnitLabelPlural()} - سورة ${nearReviewRange.surahName}`
          : 'لا توجد مراجعة قريبة',
        verseRange: nearReviewRange,
      },
      farReview: {
        pages: pagesOfRange(farReviewRange),
        juzNumber: juzOfRange(farReviewRange),
        unitLabel: farReviewRange
          ? (memorizationUnit === 'pages' && farReviewAmount > 0 && farReviewAmount < 1
              ? getPageFractionLabel(farReviewRange.startVerse, farReviewAmount, farReviewRange.surahName)
              : memorizationUnit === 'pages'
              ? `ص${farReviewRange.startVerse}${farReviewRange.endVerse !== farReviewRange.startVerse ? `-${farReviewRange.endVerse}` : ''} (${farReviewRange.surahName})`
              : formatVerseRangeLabel(farReviewRange))
          : '',
        description: farReviewRange
          ? memorizationUnit === 'pages'
            ? `مراجعة بعيدة: ${farReviewAmount < 1 ? (farReviewAmount === 0.5 ? `نصف الصفحة ${farReviewRange.startVerse}` : `ربع الصفحة ${farReviewRange.startVerse}`) : `صفحة ${farReviewRange.startVerse}${farReviewRange.endVerse !== farReviewRange.startVerse ? `-${farReviewRange.endVerse}` : ''}`} - سورة ${farReviewRange.surahName}`
            : memorizationUnit === 'verses'
            ? `مراجعة بعيدة: سورة ${farReviewRange.surahName} آية ${farReviewRange.startVerse}-${farReviewRange.endVerse}`
            : `مراجعة بعيدة: ${farReviewAmount} ${getUnitLabelPlural()} - سورة ${farReviewRange.surahName}`
          : 'لا توجد مراجعة بعيدة',
        verseRange: farReviewRange,
      },
      tomorrowPreparation: {
        pages: prepPages,
        description: memorizationUnit === 'verses'
          ? `استعداد للغد: ${dailyAmount} آيات`
          : prepPages.length > 0 
            ? `استعداد للغد: ${memorizationUnit === 'pages' ? `صفحات ${prepPages.join('، ')}` : `${prepAmount} ${memorizationUnit === 'rub' ? 'ربع' : 'حزب'}`}` 
            : 'لا يوجد تحضير',
      },
      weeklyPreparation: {
        pages: [],
        description: memorizationUnit === 'verses'
          ? `استمع للآيات القادمة (${weeklyPrepAmount} آية)`
          : weeklyPrepStartSurah && weeklyPrepEndSurah
          ? `ص${weeklyPrepStartPage}${weeklyPrepEndPage !== weeklyPrepStartPage ? `-${weeklyPrepEndPage}` : ''} (${weeklyPrepStartSurah.arabicName}${weeklyPrepStartSurah.number !== weeklyPrepEndSurah.number ? ` - ${weeklyPrepEndSurah.arabicName}` : ''})`
          : `استمع أو اقرأ ${weeklyPrepAmount} ${getUnitLabelPlural()}`,
        totalUnits: weeklyPrepAmount,
      },
      completed: {
        newMemorization: false,
        nearReview: false,
        farReview: false,
        preparation: false,
        weeklyPreparation: false,
      },
    };

    // المراجعة القريبة = آخر المحفوظ الجديد + مقدار من السور المختارة (الترتيب المخصص)
    if (nearListRange) {
      const { startVerse: from, endVerse: to } = nearListRange;
      const listLabel = `ص${from}${to !== from ? `-${to}` : ''} (${nearListRange.surahName})`;
      const hasRecent = !!nearReviewRange;
      task.nearReview = {
        surahName: hasRecent ? `${task.nearReview.surahName} + ${nearListRange.surahName}` : nearListRange.surahName,
        pages: [...new Set([...task.nearReview.pages, ...pagesOfRange(nearListRange)])].sort((x, y) => x - y),
        unitLabel: hasRecent ? `${task.nearReview.unitLabel} + ${listLabel}` : listLabel,
        description: hasRecent
          ? `${task.nearReview.description} + من السور المختارة: ${listLabel}`
          : `مراجعة قريبة من السور المختارة: ${listLabel}`,
        // عند الدمج نترك العدّ لقائمة الصفحات
        verseRange: hasRecent ? undefined : nearListRange,
      };
    }

    if (isIntensiveDay && intensive && intensivePlan) {
      const pages = intensivePlan[intensiveIndex];
      const surahLabel = pages.length > 0 ? surahLabelForPages(pages[0], pages[pages.length - 1]) : '';
      const pagesLabel = pages.length > 0 ? `${formatPageRuns(pages)} (${surahLabel})` : '';
      const isLastDay = intensiveIndex === intensive.days - 1;

      task.intensive = { day: intensiveIndex + 1, totalDays: intensive.days };
      task.newMemorization = {
        surahName: '',
        pages: [],
        unitLabel: `مراجعة مكثفة — يوم ${intensiveIndex + 1} من ${intensive.days}`,
        description: 'فترة مراجعة مكثفة — لا حفظ جديد',
      };
      task.nearReview = {
        surahName: '',
        pages: [],
        unitLabel: '',
        description: 'لا توجد مراجعة قريبة — فترة مراجعة مكثفة',
      };
      task.farReview = {
        pages,
        juzNumber: pages.length > 0 ? getJuzByPage(pages[0])?.number || 0 : 0,
        unitLabel: pagesLabel,
        description: pages.length > 0
          ? `مراجعة مكثفة: ${pages.length} صفحة — ${pagesLabel}`
          : 'لا يوجد محفوظ للمراجعة',
      };
      // في آخر يوم نُبقي تحضير الغد استعداداً لاستئناف الحفظ
      if (!isLastDay) {
        task.tomorrowPreparation = { pages: [], description: 'لا يوجد تحضير — فترة مراجعة مكثفة' };
      }
    }
    if (memDaysAhead === 0 && !(isWeekly && !customMemDays)) {
      task.weeklyPreparation = { pages: [], description: 'لا يوجد — فترة مراجعة مكثفة', totalUnits: 0 };
    }

    tasks.push(task);
  }
  
  return tasks;
};

export const formatArabicDate = (dateString: string): string => {
  const date = new Date(dateString);
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  };
  return date.toLocaleDateString('ar-SA', options);
};
