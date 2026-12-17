import { bind, esc, notify } from './ui.mjs';
import { neighbours } from './stage-layout.mjs';
import { byId, logicState, phaseNames } from './behavior.mjs';
import { activeVersion, prettyRule, ruleAt, ruleKey } from './requirements.mjs';
import { changeConnection, proposeRule, reviewedDependency, ruleReason, reviewCounts } from './dependency-edit.mjs';

// Both layouts use the exact same hit area, selection and staged commands.
export function wire(from, to, color, d, tip, width) {
  return `<g data-from="${esc(from)}" data-to="${esc(to)}" class="wire ${color}">
    <path class="wireHit" d="${d}" fill="none" stroke="transparent" stroke-width="16"/>
    <path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}"/>
    <path fill="currentColor" d="${tip}"/></g>`;
}

export function graphTools({ reviewMode, choose, refresh, commit, allowed, lock = () => {} }) {
  let from = null, edit = null, context = null;
  // An untouched auto-opened form permits navigation and undo like the summary.
  const busy = () => !!edit && !edit.auto;
  function reset() {
    from = edit = context = null;
  }
  function draw({ doc, snapshot, graph, focus, canvas, dock, extra = '', evidence = '', inspect = false }) {
    const time = snapshot.time;
    const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
    const active = nodes.get(focus);
    const step = active && byId(doc, active.target || active.id);
    const key = step && ruleKey(step, time);
    if (context?.doc !== doc || context.revision !== doc.revision) reset();
    else if (context.focus !== focus || context.key !== key) {
      // A seek may cross a timed rule boundary. Keep typed notes attached to
      // the original step/version until the reviewer applies or cancels them.
      if (busy() && dock.querySelector('[data-rule-form]')) return;
      reset();
    }
    context = { doc, revision: doc.revision, focus, key };
    const states = logicState(graph, snapshot);
    const near = neighbours(graph, focus);
    const label = (id) => nodes.get(id)?.label || nodes.get(id)?.operator || id;
    const met = (id) => states.get(id)?.passed || snapshot.done.includes(id);
    const name = (id) => esc(label(id));
    const explain = (rule) => esc(prettyRule(rule, label));
    const status = (id) => doc.astra?.reviews?.[ruleKey(byId(doc, id), time)]?.status || '待审';
    const version = step && activeVersion(step, time);
    const versionText = version ? version.time_s + ' 秒起' : '原条件';
    if (from && !graph.edges.some((e) => e.to === focus && e.from === from)) from = null;
    const selectedEdge = (edge) => from === edge.from && edge.to === focus;
    const edgeAttrs = (edge) => `data-from="${esc(edge.from)}" data-to="${esc(edge.to)}" aria-pressed="${selectedEdge(edge)}"`;
    for (const el of canvas.querySelectorAll('.verticalStep, [data-live-gate]')) {
      const id = el.dataset.liveEvent || el.dataset.liveGate;
      el.setAttribute('aria-pressed', String(id === focus));
      if (!reviewMode || nodes.get(id)?.kind !== 'step') continue;
      el.dataset.ruleStatus = status(id);
      el.title += ' · 依赖' + status(id);
    }
    const inputs = new Map(near.inputs.map(({ edge }) => [edge.from, edge.to]));
    // Paths are laid out globally. Selection changes emphasis only.
    for (const el of canvas.querySelectorAll('.wire')) {
      const { from: source, to } = el.dataset;
      el.classList.toggle('trace', source === focus || to === focus ||
        inputs.get(source) === to || nodes.get(source)?.target === focus);
      el.setAttribute('aria-pressed', String(selectedEdge(el.dataset)));
      el.setAttribute('aria-label', '选择依赖 ' + label(source) + ' → ' + label(to));
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
    }
    const check = () => {
      const blocked = allowed(step.id);
      if (blocked) notify(blocked);
      return !blocked;
    };
    function start(command) {
      if (!check()) return;
      try {
        const rule = command && proposeRule(doc, time, active.id, command);
        lock(active.id);
        edit = { rule, time };
        refresh();
      } catch (error) {
        notify(error.message);
      }
    }
    const back = () => {
      edit = null;
      refresh();
    };
    function selectEdge(el) {
      if (busy()) return notify('请先保存或取消图上的修改');
      const undo = from && from === el.dataset.from && focus === el.dataset.to;
      reset();
      choose(nodes.get(el.dataset.liveGate || el.dataset.to), false);
      if (el.dataset.from && !undo) {
        from = el.dataset.from;
        refresh();
      }
    }
    canvas.onclick = (event) => {
      const el = event.target.closest('.verticalStep,[data-live-gate],[data-from]');
      if (!el) return;
      event.stopPropagation();
      if (el.dataset.liveEvent) {
        if (busy()) return notify('请先保存或取消图上的修改');
        reset();
        choose(nodes.get(el.dataset.liveEvent), true);
      } else selectEdge(el);
    };
    canvas.onkeydown = (event) => {
      if (!event.target.matches('.wire') || !['Enter', ' '].includes(event.key)) return;
      event.stopPropagation();
      event.preventDefault();
      if (!canvas.closest('.nodeWorking')) selectEdge(event.target);
    };
    if (!active) return;
    if (active.unbound) {
      const op = active.operator;
      const other = op === 'OR' ? 'AND' : 'OR';
      dock.innerHTML = `<div class="ruleTitle"><b>${op} · ${op === 'OR' ? '任一满足' : '全部满足'}</b>
        ${from ? '' : action('toggle', '改为 ' + other, 'tint')}</div>
        <div class="ruleDesc">${from ? name(from) + ' → ' + op : '可从菱形下方的蓝点连到后续步骤'}</div>
        ${from ? '' : links('输入', near.inputs, true)}`;
      bind(dock, '[data-wire]', selectEdge);
      on('toggle', () => {
        const blocked = allowed(focus);
        if (blocked) return notify(blocked);
        try {
          const { next } = changeConnection(doc, time, focus, { toggle: true });
          reset();
          if (commit(d => Object.assign(d, next))) choose(active, false);
        } catch (error) { notify(error.message); }
      });
      return;
    }
    // Keep the active input and caret while the main player advances.
    if (edit && dock.querySelector('[data-rule-form]')) return;
    const review = doc.astra?.reviews?.[key];
    const title = `<div class="ruleTitle"><b title="${name(step.id)}">${name(step.id)}</b>
      <span>${reviewMode || version ? versionText : ''}</span>${edit ? '' : extra}</div>`;
    function action(id, text, style = '') {
      return `<button data-rule="${id}" class="${style}">${text}</button>`;
    }
    function on(id, fn) {
      bind(dock, '[data-rule="' + id + '"]', fn);
    }
    const { passed, total, next } = reviewMode ? reviewCounts(doc, key) : {};
    function advance(row, continuous) {
      reset();
      choose(nodes.get(row.id), true, row);
      if (continuous && !allowed(row.id)) {
        edit = { rule: null, time: row.time, auto: true };
        refresh();
      }
    }
    if (edit) {
      const { rule, time: at } = edit;
      const reason = ruleReason(step, at);
      dock.innerHTML = `<div data-rule-form>${title}
        ${rule ? `<div class="ruleBefore">原先 · ${explain(ruleAt(step, at))}</div>` : ''}
        <div class="ruleDesc">${rule ? '修改后 · ' : ''}${explain(rule || ruleAt(step, at))}</div>
        <label>${version ? '版本依据' : '依赖依据'}<input data-reason maxlength="1000" value="${esc(reason)}" placeholder="调换顺序会缺少什么？"></label>
        ${rule ? '' : `<label>审核备注<input data-note maxlength="1000" value="${esc(review?.note)}" placeholder="选填"></label>`}
        <div class="ruleBtns">${action('cancel', '取消')}
        ${rule ? action('save', '保存修改', 'primary') : action('revise', '需修订', 'danger') + action('pass', '通过', 'primary')}</div></div>`;
      dock.querySelector('[data-rule-form]').oninput = () => {
        edit.auto = false;
        lock(active.id);
      };
      on('cancel', back);
      const apply = (status) => {
        if (!check()) return;
        try {
          const updated = reviewedDependency(doc, step.id, at, {
            rule, reason: dock.querySelector('[data-reason]').value.trim(),
            note: dock.querySelector('[data-note]')?.value.trim(), status,
          });
          reset();
          const saved = commit((d) => Object.assign(d, updated));
          if (saved && status === '通过') {
            if (next) return advance(next, true);
            notify('依赖关系已全部审核通过');
          }
          choose(nodes.get(step.id), false);
        } catch (e) {
          notify(e.message);
        }
      };
      on('save', () => apply('已修改'));
      on('pass', () => apply('通过'));
      on('revise', () => apply('需修订'));
      return;
    }
    const op = active.operator;
    const state = states.get(active.id);
    const condition = op ? `${op} · ${op === 'AND' ? '全部满足' : '满足一项即可'}` +
      (reviewMode ? ` · ${state.count}/${state.inputs.length}` : '') : '';
    const editHint = nodes.get(from)?.kind === 'step' ? '拖白点改接，按 Delete 断开' : '删除会移除整组条件';
    const summary = from ? name(from) + ' → ' + name(active.id) + ' · ' + editHint : condition;
    function links(label, items, input) {
      if (!items.length) return '';
      const chips = items.map(({ id, edge }) =>
        `<button class="${reviewMode && input && met(id) ? 'yes' : ''}" ${edgeAttrs(edge)} data-wire="${esc(edge.from)}"
          title="${name(id)}${reviewMode ? ' · ' + esc(phaseNames[snapshot.phase.get(id)] || '条件组') : ''}">${name(id)}</button>`);
      return `<div class="nearGroup"><span>${label}</span><div class="conditionChips">${chips.join('')}</div></div>`;
    }
    const selectedRules = inspect && !from ? links('前置', near.inputs, true) +
      (!op ? links('后续', near.outputs, false) : '') : '';
    const toggle = !from && op ? action('toggle', op === 'AND' ? '改为 OR' : '改为 AND') : '';
    const reviewBar = reviewMode ? `<div class="ruleProgress"><span>依赖${esc(status(step.id))} · ${passed}/${total}</span>
      ${toggle}${next && !op ? action('next', '下一待审', 'jumpLink') : ''}${action('review', '核验', 'tint')}</div>`
      : toggle ? `<div class="ruleBtns">${toggle}</div>` : '';
    if (!reviewMode && !inspect) {
      dock.innerHTML = '';
      return;
    }
    dock.innerHTML = `${inspect ? title : ''}${summary ? `<div class="ruleDesc">${summary}</div>` : ''}
      ${selectedRules}${!from && !op ? evidence : ''}${reviewBar}`;
    bind(dock, '[data-wire]', selectEdge);
    on('next', () => {
      if (check()) advance(next, false);
    });
    on('toggle', () => start({ toggle: true }));
    on('review', () => start(null));
  }
  return { draw, reset, busy, selection: () => ({ id: context?.focus, from }) };
}
