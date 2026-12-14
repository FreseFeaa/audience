// Скрытые последствия выбора. Вызывается из applyChoice() ровно один раз на каждый ответ.
// Ни одна карточка не имеет собственного кода — всё описывается данными в JSON.
//
// У одного ответа (left / right) может быть сразу несколько последствий:
//   setFlags:  ["a", "b"]                       — установить флаги
//   clearFlags:["c"]                            — снять флаги
//   vars:      { name: +1 }                     — изменить скрытые переменные
//   relations: { merchant: -1 }                 — изменить отношения с персонажами
//   schedule:  [{ card, after, wait? }, ...]    — запустить отложенные события

export const RELATION_LIMIT = 5;

// catalog — { cardsById, eventsById }: что можно ставить в очередь.
export function applyConsequences(choice, world, catalog) {
  for (const flag of choice.setFlags ?? []) {
    world.flags[flag] = true;
  }

  for (const flag of choice.clearFlags ?? []) {
    delete world.flags[flag];
  }

  for (const [name, delta] of Object.entries(choice.vars ?? {})) {
    world.vars[name] = (world.vars[name] ?? 0) + delta;
  }

  for (const [who, delta] of Object.entries(choice.relations ?? {})) {
    const next = (world.relations[who] ?? 0) + delta;
    world.relations[who] = Math.max(-RELATION_LIMIT, Math.min(RELATION_LIMIT, next));
  }

  for (const entry of choice.schedule ?? []) {
    scheduleCard(world, entry, catalog);
  }
}

// В очередь можно поставить карточку цепочки ({ card }) или мероприятие ({ event }).
// after: N — между этим ответом и событием пройдёт ровно N других карточек
// (любых: обычных, цепочек, мероприятий). after: 0 — событие следующим.
export function scheduleCard(world, entry, catalog) {
  const isEvent = entry.event !== undefined;
  const target = isEvent ? catalog.eventsById?.[entry.event] : catalog.cardsById[entry.card];
  if (!target) return;

  // Защита от дублей: одно и то же событие не стоит в очереди дважды
  // и не запускается заново, если оно «только один раз» и уже было.
  if (isEvent) {
    if (world.eventsDone[target.id] || world.activeEvent?.id === target.id) return;
    if (world.pending.some(item => item.event === target.id)) return;
  } else {
    if (target.once && world.seen[target.id]) return;
    if (world.pending.some(item => item.card === target.id)) return;
  }

  world.pending.push({
    [isEvent ? "event" : "card"]: target.id,
    due: world.turn + (entry.after ?? 0) + 1,
    wait: Boolean(entry.wait),
    seq: world.nextSeq++
  });
}
