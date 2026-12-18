// Генерація задач (п. 2.2.4, формули 2.11–2.12). Дати: рядки YYYY-MM-DD.

const DAY = 86_400_000;
const GRACE_DAYS = 7;

export function addDays(iso, days) {
  return new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10);
}

export function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY);
}

/** Сьогоднішня дата за київським часом. */
export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date());
}

/**
 * Термін d = D − δ (2.11). Якщо він уже минув, задача отримує «сьогодні + 7 днів»,
 * але не пізніше за день весілля.
 */
export function taskDueDate(weddingDate, daysBefore, now) {
  const due = addDays(weddingDate, -daysBefore);
  if (due >= now) return due;
  const soon = addDays(now, GRACE_DAYS);
  return soon < weddingDate ? soon : weddingDate;
}

export function generateTasks(templates, weddingDate, now) {
  return templates.map((t) => ({ title: t.title, dueDate: taskDueDate(weddingDate, t.daysBefore, now) }));
}

export function isOverdue(task, now) {
  return task.status !== 'done' && task.dueDate < now;
}

/** Загальний прогрес підготовки у відсотках (2.12). */
export function progress(tasks) {
  if (tasks.length === 0) return 0;
  return Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100);
}
