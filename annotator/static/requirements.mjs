// Same expression is used by the player, the editor, the evaluator and both interchange formats.
export function baseRule(e) {
  return (
    e.requirement ?? { all: (e.gates || []).map((row) => (row.length === 1 ? row[0] : { any: row })) }
  );
}
export function ruleAt(e, t = Infinity) {
  return activeVersion(e, t)?.requires ?? baseRule(e);
}
export function leaves(rule, depth = 0) {
  if (typeof rule === 'string' && depth > 0) return [rule];
  if (!rule || typeof rule !== 'object' || depth > 6 || Object.keys(rule).length !== 1)
    throw Error('前置条件格式无效或嵌套超过六层');
  const op = Object.keys(rule)[0],
    children = rule[op];
  if (
    !['all', 'any'].includes(op) ||
    !Array.isArray(children) ||
    (children.length < 2 && (depth || op === 'any'))
  )
    throw Error('OR 和嵌套条件组至少需要两项');
  return children.flatMap((x) => leaves(x, depth + 1));
}
export function satisfied(rule, done) {
  if (typeof rule === 'string') return done.has(rule);
  return rule.all ? rule.all.every((x) => satisfied(x, done)) : rule.any.some((x) => satisfied(x, done));
}
export function prettyRule(rule, name = (x) => x, level = 0) {
  if (typeof rule === 'string') return name(rule);
  const value = (rule.all || rule.any)
    .map((x) => prettyRule(x, name, level + 1))
    .join(rule.all ? ' 且 ' : ' 或 ');
  return value ? (level ? '(' + value + ')' : value) : '无前置';
}
export function remap(rule, f) {
  if (typeof rule === 'string') return f(rule);
  const op = rule.all ? 'all' : 'any';
  return { [op]: rule[op].map((x) => remap(x, f)) };
}
export function clauses(rule) {
  if (typeof rule === 'string') return [[rule]];
  if (rule.all) return rule.all.flatMap(clauses);
  return rule.any.map(clauses).reduce((a, b) => {
    if (a.length * b.length > 512) throw Error('前置组合过多，请拆分步骤');
    return a.flatMap((x) => b.map((y) => [...x, ...y]));
  });
}
export function checkRules(nodes, duration) {
  const index = new Map(nodes.map((n) => [n.id, n]));
  const times = new Set([-1, 0]);
  for (const node of nodes) {
    if (node.versions != null && (!Array.isArray(node.versions) || node.versions.length > 250))
      throw Error('依赖版本列表无效');
    let prev = -1;
    for (const version of node.versions || []) {
      const t = version.time_s;
      if (
        !Number.isFinite(t) ||
        t < Math.max(0, node.from || 0) ||
        t <= prev ||
        t >= duration ||
        !version.reason?.trim()
      )
        throw Error(node.id + ' 的前置版本时间或依据无效');
      times.add(t);
      prev = t;
      if (leaves(version.requires).some((k) => (index.get(k)?.from || 0) > t))
        throw Error('前置条件引用了当时尚未生效的步骤');
    }
  }
  for (const t of times) {
    const seen = new Set(),
      stack = new Set();
    function visit(k) {
      if (seen.has(k)) return;
      if (stack.has(k)) throw Error((t < 0 ? '原始条件' : t + ' 秒') + '存在循环依赖');
      if (!index.has(k)) throw Error('前置步骤缺失');
      stack.add(k);
      const rule = ruleAt(index.get(k), t),
        ids = leaves(rule);
      if (new Set(ids).size !== ids.length) throw Error('前置步骤重复');
      clauses(rule);
      for (const prev of ids) visit(prev);
      stack.delete(k);
      seen.add(k);
    }
    for (const k of index.keys()) visit(k);
  }
}

// A diamond's group is its one-based path in the active rule (see dependencyGraph).
// Change the expression, never the derived list of edges or a flattened copy.
export function editRule(rule, node, action) {
  const path = node.kind === 'logic' && node.group != null
    ? String(node.group).split('.').map((n) => Number(n) - 1)
    : [];
  function visit(group, depth) {
    const op = group?.all ? 'all' : 'any';
    if (!Array.isArray(group?.[op])) throw Error('条件组已变化，请重新选择');
    const items = [...group[op]];
    if (depth < path.length) {
      const i = path[depth];
      items[i] = visit(items[i], depth + 1);
    } else if (action.add) {
      // Clicking the step adds a required input. Clicking an OR adds an alternative.
      if (node.kind === 'step' && op === 'any') return { all: [group, action.add] };
      items.push(action.add);
    } else if (action.toggle && node.kind === 'logic') {
      return { [op === 'all' ? 'any' : 'all']: items };
    } else if (action.remove >= 0) {
      if (node.kind === 'step') return { all: [] };
      if (action.remove >= items.length) throw Error('连线已变化，请重新选择');
      items.splice(action.remove, 1);
      if (items.length === 1) return items[0];
    } else throw Error('请选择要修改的依赖');
    return { [op]: items };
  }
  const result = visit(rule, 0);
  // A legacy single OR clause is wrapped in an implicit ALL. Switching that
  // clause to AND must produce normal required rows, not a redundant ALL.
  if (result.all?.length === 1 && result.all[0]?.all) return result.all[0];
  return typeof result === 'string' ? { all: [result] } : result;
}

export function activeVersion(step, t) {
  return step.versions?.findLast((v) => v.time_s <= t);
}

// Keep plain AND-of-ORs editable in the legacy task-tree form. Preserve recursive
// rules exactly, including the original rule if a timed revision is being edited.
export function setRule(step, t, rule) {
  leaves(rule);
  const version = activeVersion(step, t);
  if (version) {
    version.requires = rule;
    return;
  }
  const rows = rule.all || [rule];
  if (!step.requirement && rows.every((x) =>
    typeof x === 'string' || x.any?.every((y) => typeof y === 'string')
  )) {
    step.gates = rows.map((x) => typeof x === 'string' ? [x] : x.any);
  } else {
    step.requirement = rule;
    step.gates = [];
  }
}

export function ruleKey(step, t) {
  const version = activeVersion(step, t);
  return 'rules:' + step.id + (version ? '@' + version.time_s : '');
}
