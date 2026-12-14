// Same expression is used by the player, the editor, the evaluator and both interchange formats.
export function baseRule(e) {
  return (
    e.requirement ?? { all: (e.gates || []).map((row) => (row.length === 1 ? row[0] : { any: row })) }
  );
}
export function ruleAt(e, t = Infinity) {
  return e.versions?.findLast((rev) => rev.time_s <= t)?.requires ?? baseRule(e);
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
