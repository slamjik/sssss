import { toDateKey } from './dateUtils';
import { expandEventsInRange } from './recurrence';
import type {
  CalendarEvent,
  Category,
  CategoryWorkload,
  ExpandedEventInstance,
  ScheduleConflict,
  WorkloadSummary,
} from './types';

export function detectScheduleConflicts(instances: ExpandedEventInstance[]): ScheduleConflict[] {
  const timed = instances
    .filter((item) => !item.allDay && item.status !== 'cancelled')
    .map((item) => ({
      item,
      startMs: new Date(item.occurrenceStartIso).getTime(),
      endMs: new Date(item.occurrenceEndIso).getTime(),
    }))
    .filter((entry) => !Number.isNaN(entry.startMs) && !Number.isNaN(entry.endMs) && entry.endMs > entry.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < timed.length; i++) {
    const current = timed[i];
    for (let j = i + 1; j < timed.length; j++) {
      const next = timed[j];
      if (next.startMs >= current.endMs) {
        break;
      }
      const overlapStart = Math.max(current.startMs, next.startMs);
      const overlapEnd = Math.min(current.endMs, next.endMs);
      const overlapMinutes = Math.round((overlapEnd - overlapStart) / 60000);
      if (overlapMinutes > 0) {
        conflicts.push({
          firstEventId: current.item.id,
          firstTitle: current.item.title,
          secondEventId: next.item.id,
          secondTitle: next.item.title,
          overlapStartIso: new Date(overlapStart).toISOString(),
          overlapEndIso: new Date(overlapEnd).toISOString(),
          overlapMinutes,
        });
      }
    }
  }
  return conflicts;
}

export function computeWorkloadSummary(
  events: CalendarEvent[],
  categories: Category[],
  rangeStart: Date,
  rangeEnd: Date,
): WorkloadSummary {
  const activeEvents = events.filter((e) => e.status !== 'cancelled');
  const expanded = expandEventsInRange(activeEvents, rangeStart, rangeEnd);
  const conflicts = detectScheduleConflicts(expanded);

  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  const workloadByCat = new Map<string, CategoryWorkload>();
  const dayCounts = new Map<string, number>();

  let totalHours = 0;
  let scheduledCount = 0;
  let completedCount = 0;

  for (const inst of expanded) {
    if (inst.status === 'completed') completedCount += 1;
    else if (inst.status === 'scheduled') scheduledCount += 1;

    const startDate = new Date(inst.occurrenceStartIso);
    const endDate = new Date(inst.occurrenceEndIso);
    const key = toDateKey(startDate);
    dayCounts.set(key, (dayCounts.get(key) || 0) + 1);

    const durationHours = inst.allDay
      ? 1
      : Math.max(0.25, (endDate.getTime() - startDate.getTime()) / 3_600_000);
    totalHours += durationHours;

    const cat = categoryMap.get(inst.categoryId);
    const catId = cat ? cat.id : 'uncategorized';
    const existing = workloadByCat.get(catId) || {
      categoryId: catId,
      categoryName: cat ? cat.name : 'Без категории',
      color: cat ? cat.color : 'slate',
      eventCount: 0,
      totalHours: 0,
    };
    existing.eventCount += 1;
    existing.totalHours = Math.round((existing.totalHours + durationHours) * 10) / 10;
    workloadByCat.set(catId, existing);
  }

  let busiestDateKey: string | null = null;
  let busiestDateCount = 0;
  for (const [dateKey, count] of dayCounts.entries()) {
    if (count > busiestDateCount) {
      busiestDateCount = count;
      busiestDateKey = dateKey;
    }
  }

  const byCategory = Array.from(workloadByCat.values()).sort(
    (a, b) => b.totalHours - a.totalHours,
  );

  return {
    totalEvents: expanded.length,
    scheduledCount,
    completedCount,
    totalHours: Math.round(totalHours * 10) / 10,
    conflictCount: conflicts.length,
    conflicts,
    byCategory,
    busiestDateKey,
    busiestDateCount,
  };
}

export interface PositionedEvent {
  instance: ExpandedEventInstance;
  colIndex: number;
  colCount: number;
}

export function layoutOverlappingEvents(instances: ExpandedEventInstance[]): PositionedEvent[] {
  const sorted = [...instances].sort((a, b) => {
    const startDiff =
      new Date(a.occurrenceStartIso).getTime() - new Date(b.occurrenceStartIso).getTime();
    if (startDiff !== 0) return startDiff;
    return new Date(b.occurrenceEndIso).getTime() - new Date(a.occurrenceEndIso).getTime();
  });

  // Group into connected overlapping clusters
  const clusters: ExpandedEventInstance[][] = [];
  let currentCluster: ExpandedEventInstance[] = [];
  let clusterEndMs = -Infinity;

  for (const inst of sorted) {
    const startMs = new Date(inst.occurrenceStartIso).getTime();
    const endMs = Math.max(startMs + 30 * 60_000, new Date(inst.occurrenceEndIso).getTime());
    if (currentCluster.length === 0 || startMs < clusterEndMs) {
      currentCluster.push(inst);
      clusterEndMs = Math.max(clusterEndMs, endMs);
    } else {
      clusters.push(currentCluster);
      currentCluster = [inst];
      clusterEndMs = endMs;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: PositionedEvent[] = [];
  for (const cluster of clusters) {
    const columnEndTimes: number[] = [];
    const assignments: { instance: ExpandedEventInstance; colIndex: number }[] = [];

    for (const inst of cluster) {
      const startMs = new Date(inst.occurrenceStartIso).getTime();
      const endMs = Math.max(startMs + 30 * 60_000, new Date(inst.occurrenceEndIso).getTime());
      let assignedCol = -1;
      for (let c = 0; c < columnEndTimes.length; c++) {
        if (columnEndTimes[c] <= startMs) {
          assignedCol = c;
          columnEndTimes[c] = endMs;
          break;
        }
      }
      if (assignedCol === -1) {
        assignedCol = columnEndTimes.length;
        columnEndTimes.push(endMs);
      }
      assignments.push({ instance: inst, colIndex: assignedCol });
    }

    const colCount = Math.max(1, columnEndTimes.length);
    for (const item of assignments) {
      positioned.push({
        instance: item.instance,
        colIndex: item.colIndex,
        colCount,
      });
    }
  }

  return positioned;
}

