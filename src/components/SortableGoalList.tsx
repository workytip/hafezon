import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, ChevronUp, GripVertical, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Goal {
  id: string;
  icon: string;
  label: string;
}

interface SortableGoalListProps {
  items: Goal[];
  onReorder: (draggedId: string, targetId: string) => void;
  onMove: (id: string, dir: 'up' | 'down') => void;
  onRemove: (id: string) => void;
}

const GoalRow = ({
  goal, isFirst, isLast, onMove, onRemove,
}: {
  goal: Goal;
  isFirst: boolean;
  isLast: boolean;
  onMove: (dir: 'up' | 'down') => void;
  onRemove: () => void;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: goal.id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-1 rounded-lg border bg-muted/30 p-1.5',
        isDragging ? 'z-50 border-primary bg-background opacity-80 shadow-lg' : 'border-border',
      )}
    >
      {/* مقبض السحب: يعمل بالفأرة وباللمس (ضغطة قصيرة ثم سحب) */}
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none rounded p-1.5 hover:bg-accent active:cursor-grabbing"
        aria-label="اسحب لتغيير الترتيب"
      >
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </div>
      <span className="text-xl">{goal.icon}</span>
      <span className="min-w-0 flex-1 truncate text-sm">{goal.label}</span>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={isFirst}
        onClick={() => onMove('up')} aria-label="لأعلى">
        <ChevronUp className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={isLast}
        onClick={() => onMove('down')} aria-label="لأسفل">
        <ChevronDown className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:bg-destructive/15 hover:text-destructive"
        onClick={onRemove} aria-label="حذف">
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
};

export const SortableGoalList = ({ items, onReorder, onMove, onRemove }: SortableGoalListProps) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // على الجوال: ضغطة قصيرة قبل السحب حتى لا يتعارض مع تمرير الصفحة
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map(g => g.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-1.5">
          {items.map((g, i) => (
            <GoalRow
              key={g.id}
              goal={g}
              isFirst={i === 0}
              isLast={i === items.length - 1}
              onMove={dir => onMove(g.id, dir)}
              onRemove={() => onRemove(g.id)}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
};
