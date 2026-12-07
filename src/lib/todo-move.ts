import { addDays, format, isValid, parseISO } from "date-fns";
import type { Todo } from "@/lib/day-data";

export function offsetTodoDate(source: string, days: number): string {
  return format(addDays(parseISO(source), days), "yyyy-MM-dd");
}

export function moveTodo<T extends { todos: Todo[] }>(
  store: Record<string, T>, source: string, target: string, id: string, emptyDay: () => T,
): Record<string, T> {
  if (source === target || !/^\d{4}-\d{2}-\d{2}$/.test(target) || !isValid(parseISO(target))) return store;
  const from = store[source];
  const item = from?.todos.find((todo) => todo.id === id);
  if (!from || !item) return store;
  const to = store[target] ?? emptyDay();
  if (to.todos.some((todo) => todo.id === id)) return store;
  return {
    ...store,
    [source]: { ...from, todos: from.todos.filter((todo) => todo.id !== id) },
    [target]: { ...to, todos: [...to.todos, item] },
  };
}