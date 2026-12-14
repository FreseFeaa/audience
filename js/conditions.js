// Проверка условий появления карточки. Чистая функция: ничего не меняет.
//
// Поддерживаемые условия:
//   flags:     ["a", "b"]                 — все эти флаги должны быть установлены
//   notFlags:  ["c"]                      — ни один из этих флагов не должен быть установлен
//   vars:      { name: { min, max } }     — скрытые переменные (если не задана — 0)
//   relations: { who:  { min, max } }     — отношения с персонажами (если нет — 0)
//   resources: { treasury: { min, max } } — текущие значения четырёх ресурсов
//   minTurn:   число                      — карточка не раньше N-й по счёту

function inRange(value, range) {
  if (range.min !== undefined && value < range.min) return false;
  if (range.max !== undefined && value > range.max) return false;
  return true;
}

function allInRange(requirements, values) {
  for (const [name, range] of Object.entries(requirements)) {
    if (!inRange(values[name] ?? 0, range)) return false;
  }
  return true;
}

export function checkConditions(conditions, world, stats) {
  if (!conditions) return true;

  if (conditions.flags?.some(flag => !world.flags[flag])) return false;
  if (conditions.notFlags?.some(flag => world.flags[flag])) return false;

  if (conditions.vars && !allInRange(conditions.vars, world.vars)) return false;
  if (conditions.relations && !allInRange(conditions.relations, world.relations)) return false;
  if (conditions.resources && !allInRange(conditions.resources, stats)) return false;

  // Карточка, которая будет показана следующей, имеет номер world.turn + 1.
  if (conditions.minTurn !== undefined && world.turn + 1 < conditions.minTurn) return false;

  return true;
}
