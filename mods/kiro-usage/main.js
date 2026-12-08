import { View, div, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import {
  spaces,
  agents,
  theme,
  run,
  window,
  keys,
  exec,
  shared,
  setShared,
  openOverlay,
  closeOverlay,
  props,
  checking,
  appHome,
} from 'herdr';

// appHome() returns the herdr-app config folder (e.g. ~/.config/herdr-app).
// The script sits in mods/kiro-usage/ inside it.
const SCRIPT = `${appHome()}/mods/kiro-usage/kiro-usage.mjs`;
const SHARED_KEY = 'kiro.usage';
const SHARED_ERR_KEY = 'kiro.usage.error';
const SHARED_REFRESHING_KEY = 'kiro.usage.refreshing';
const REFRESH_MS = 5 * 60 * 1000; // 5 minutes — refresh interval
const WARN_AT = 70;
const DANGER_AT = 90;

/** @param {number} pct @returns {"#e06c75" | "#e5c07b" | null} */
function usageWarning(pct) {
  return pct >= DANGER_AT ? '#e06c75' : pct >= WARN_AT ? '#e5c07b' : null;
}

async function fetchUsage() {
  if (shared(SHARED_REFRESHING_KEY)) return; // already in flight
  setShared(SHARED_REFRESHING_KEY, true);
  try {
    const { code, stdout, stderr } = await exec('node', [SCRIPT], { timeout: 25000 });
    if (code !== 0) throw new Error(stderr || `exit ${code}`);
    const data = JSON.parse(stdout);
    const breakdown = data.usageBreakdownList?.[0];
    if (!breakdown) return;
    setShared(SHARED_ERR_KEY, null);
    setShared(SHARED_KEY, {
      used: breakdown.currentUsageWithPrecision,
      limit: breakdown.usageLimitWithPrecision,
      plan: data.subscriptionInfo?.subscriptionTitle ?? 'Kiro',
      resetTs: breakdown.nextDateReset ?? data.nextDateReset ?? null,
      fetchedAt: Date.now(),
    });
  } catch (e) {
    setShared(SHARED_ERR_KEY, String(e?.message ?? e).slice(0, 200));
  } finally {
    setShared(SHARED_REFRESHING_KEY, false);
  }
}

function formatReset(ts) {
  if (!ts) return 'unknown';
  const d = new Date(ts * 1000);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatPlan(plan) {
  if (!plan) return 'Kiro';
  return plan
    .replace(/^KIRO\s*/i, 'Kiro ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/** @param {string} name @param {string} text */
function statusIcon(name, text) {
  return h_flex()
    .gap(6)
    .items_center()
    .child(svg(`mods/workspace-chrome/${name}.svg`).size(13))
    .child(text);
}

function openPopup() {
  return openOverlay({
    mod: 'kiro-usage',
    kind: 'popup',
    width: 300,
    height: 260,
    props: { popup: true },
  });
}

export default class KiroUsage extends View {
  init(_p, cx) {
    if (props()?.popup || checking()) return;
    const cached = shared(SHARED_KEY);
    if (!cached || Date.now() - cached.fetchedAt > REFRESH_MS) fetchUsage();
    cx.timer.every(REFRESH_MS, () => fetchUsage());
  }

  hint() {
    const mac = window()?.platform === 'macos';
    const mod = {
      cmd: mac ? '⌘' : 'Ctrl+',
      ctrl: mac ? '⌃' : 'Ctrl+',
      shift: mac ? '⇧' : 'Shift+',
      alt: mac ? '⌥' : 'Alt+',
      option: mac ? '⌥' : 'Alt+',
    };
    const b = keys().find((k) => k.section === 'global' && k.action === 'app.palette');
    const parts = b && b.keys.endsWith('--') ? [...b.keys.slice(0, -2).split('-'), '-'] : b?.keys.split('-');
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join('');
    return key ? `${key} commands` : 'commands';
  }

  renderPopup(t, usage, err, refreshing) {
    const overlay = props()?.overlay;
    const used = usage?.used ?? 0;
    const limit = usage?.limit ?? 50;
    const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
    const plan = formatPlan(usage?.plan);
    const reset = formatReset(usage?.resetTs);
    const fetchedAt = usage?.fetchedAt
      ? new Date(usage.fetchedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      : null;

    const barColor = usageWarning(pct) ?? '#98c379';

    const row = (label, value) =>
      h_flex()
        .justify_between()
        .items_center()
        .px(16)
        .py(5)
        .child(div().text_size(12).text_color(t.muted).child(label))
        .child(div().text_size(12.5).font_medium().text_color(t.foreground).child(value));

    return v_flex()
      .size_full()
      .bg(t.popover)
      .rounded(10)
      .overflow_hidden()
      .child(
        h_flex()
          .px(16)
          .pt(14)
          .pb(10)
          .items_center()
          .justify_between()
          .gap(8)
          .child(div().text_size(13).font_semibold().text_color(t.foreground).child('Kiro Usage'))
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .when(refreshing, (el) =>
                el.child(svg('mods/workspace-chrome/spinner.svg').size(12).flex_none().text_color(t.muted).spin(900)),
              )
              .child(
                div()
                  .text_size(11.5)
                  .text_color(t.muted)
                  .hover((el) => el.text_color(t.foreground))
                  .on_click((_event, cx) => cx.open_url('https://app.kiro.dev/settings/account'))
                  .child('Account & plan ↗'),
              ),
          ),
      )
      .when(Boolean(err) && !usage, (el) =>
        el.child(div().px(16).pb(10).text_size(11).text_color(t.blocked).child(err)),
      )
      .child(
        v_flex()
          .px(16)
          .pb(12)
          .gap(5)
          .child(
            h_flex()
              .justify_between()
              .items_center()
              .child(div().text_size(12).text_color(t.muted).child('Credits used'))
              .child(
                div()
                  .text_size(12)
                  .font_medium()
                  .text_color(t.foreground)
                  .child(`${used.toFixed(2)} / ${limit}`),
              ),
          )
          .child(
            div()
              .w_full()
              .h(5)
              .rounded(3)
              .bg(t.input)
              .child(
                div()
                  .h_full()
                  .rounded(3)
                  .bg(barColor)
                  .w(`${pct.toFixed(1)}%`),
              ),
          )
          .child(
            div()
              .text_size(11)
              .text_color(t.dim)
              .child(`${pct.toFixed(1)}% of plan used`),
          ),
      )
      .child(div().mx(16).border_t(1).border_color(t.border))
      .child(row('Subscription', plan))
      .child(row('Resets on', reset))
      .when(Boolean(fetchedAt), (el) => el.child(row('Last checked', fetchedAt)))
      .child(
        h_flex()
          .px(12)
          .pt(6)
          .pb(12)
          .gap(6)
          .justify_end()
          .child(
            h_flex()
              .id('usage-refresh')
              .gap(6)
              .items_center()
              .px(10)
              .py(4)
              .rounded(6)
              .text_size(11.5)
              .text_color(refreshing ? t.dim : t.muted)
              .when(!refreshing, (el) =>
                el.hover((inner) => inner.bg(t.hover).text_color(t.foreground)).on_click(() => fetchUsage()),
              )
              .when(refreshing, (el) =>
                el.child(svg('mods/workspace-chrome/spinner.svg').size(11).flex_none().text_color(t.dim).spin(900)),
              )
              .child(div().child(refreshing ? 'Refreshing…' : 'Refresh')),
          )
          .child(
            div()
              .id('usage-close')
              .px(10)
              .py(4)
              .rounded(6)
              .text_size(11.5)
              .text_color(t.muted)
              .hover((el) => el.bg(t.hover).text_color(t.foreground))
              .on_click(() => closeOverlay(overlay))
              .child('Close'),
          ),
      );
  }

  renderHint(t) {
    return div()
      .id('palette')
      .text_color(t.dim)
      .on_click(() => run('app.palette'))
      .child(this.hint());
  }

  renderBar(t) {
    const usage = shared(SHARED_KEY);
    const err = shared(SHARED_ERR_KEY);
    const refreshing = shared(SHARED_REFRESHING_KEY);
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === 'blocked').length;

    let chipLabel, chipColor;
    if (usage) {
      const pct = usage.limit > 0 ? (usage.used / usage.limit) * 100 : 0;
      chipLabel = `${pct.toFixed(1)}%`;
      chipColor = usageWarning(pct) ?? t.muted;
    } else if (err) {
      chipLabel = 'err';
      chipColor = t.blocked;
    } else {
      chipLabel = '…';
      chipColor = t.dim;
    }

    const kiroChip = h_flex()
      .id('kiro-usage-chip')
      .gap(5)
      .items_center()
      .px(7)
      .py(2)
      .rounded(5)
      .text_color(chipColor)
      .hover((el) => el.bg(t.hover))
      .tooltip('View Kiro usage')
      .on_click(openPopup)
      .when(refreshing, (el) =>
        el.child(svg('mods/workspace-chrome/spinner.svg').size(12).flex_none().text_color(chipColor).spin(900)),
      )
      .when(!refreshing, (el) =>
        el.child(svg('mods/kiro-usage/kiro-glyph.svg').size(12).flex_none().text_color(chipColor)),
      )
      .child(div().child(chipLabel));

    // Embedded mode (props.chip): just the chip, to sit beside other status-bar mods.
    // Add props.hint to also show the command-palette hint at the right edge.
    if (props()?.chip) {
      return h_flex()
        .size_full()
        .pl(4)
        .pr(8)
        .gap(6)
        .items_center()
        .bg(t.chrome)
        .border_t(1)
        .border_color(t.border)
        .text_size(11.8)
        .text_color(t.muted)
        .child(kiroChip)
        .when(Boolean(props()?.hint), (el) => el.child(div().flex_1()).child(this.renderHint(t)));
    }

    return h_flex()
      .size_full()
      .pl(14)
      .pr(props()?.hidePalette ? 4 : 14)
      .gap(16)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(11.8)
      .text_color(t.muted)
      .child(statusIcon(space?.machine ? 'server' : 'monitor', space?.machine ?? 'This computer'))
      .when(Boolean(space?.branch), (el) => el.child(statusIcon('branch', space.branch)))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().size(6).rounded(3).bg(t.dim))
          .child(`${list.length} ${list.length === 1 ? 'agent' : 'agents'}`)
          .when(needs > 0, (el) =>
            el.child(
              div()
                .text_color(t.blocked)
                .child(`⚑ ${needs} ${needs === 1 ? 'needs' : 'need'} you`),
            ),
          ),
      )
      .child(div().flex_1())
      .child(kiroChip)
      .when(!props()?.hidePalette, (el) => el.child(this.renderHint(t)));
  }

  render() {
    const t = theme();
    const refreshing = !!shared(SHARED_REFRESHING_KEY);
    if (props()?.popup) return this.renderPopup(t, shared(SHARED_KEY), shared(SHARED_ERR_KEY), refreshing);
    return this.renderBar(t);
  }
}
