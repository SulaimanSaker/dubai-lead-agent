/**
 * Messages for the same lead run one after another, never at the same time: two at once (a double
 * submit) would both load the same history and save an order the model never saw.
 * In-process only, which is enough for one server; several servers would need a database lock.
 */
const leadQueues = new Map<string, Promise<unknown>>();

export function oneAtATime<T>(leadId: string, task: () => Promise<T>): Promise<T> {
  const previous = leadQueues.get(leadId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  leadQueues.set(leadId, next);
  void next
    .finally(() => {
      if (leadQueues.get(leadId) === next) leadQueues.delete(leadId);
    })
    .catch(() => undefined);
  return next;
}
