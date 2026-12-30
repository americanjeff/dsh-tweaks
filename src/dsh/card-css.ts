/**
 * dsh-tweaks — the settings card's stylesheet (browser bundle).
 *
 * The card's frame is the host's own stock component (`SettingsForm`,
 * `@deepseek-ai/dsh-client-ui-primitives` — a baseline module-table row
 * this bundle may require), so its rules come with it. The stock form has
 * no boolean field primitive, so the card's switch rows re-declare the
 * stock row markup under `.dis_*` classes — the stock field-row rules
 * (dsh-client-ui-primitives settings-form `fields.module.css`,
 * 0.2.1-rc.2) copied rule-for-rule and re-prefixed, plus the one hairline
 * that stock sibling selectors cannot draw across the switch-row →
 * stock-field seam (`.dis_sep`, for when a future tweak row is a stock
 * field). The client-bundle closure gate keeps the bundle's own rules
 * under its own prefix. Every color is a `--dsw-alias-*` variable the web
 * shell defines per theme, so the rows follow light/dark automatically.
 *
 * Injected once per page as a `<style>` tag (idempotent, tagged with the
 * plugin's data attributes for the shell's plugin-CSS bookkeeping).
 */

export const CARD_CSS = [
  /* ── settings-form/fields.module.css (the switch rows' re-declared row markup) ── */
  ".dis_field{flex-direction:column;gap:6px;padding:12px 0;display:flex}",
  ".dis_field+.dis_field{border-top:0.5px solid var(--dsw-alias-border-l2)}",
  ".dis_head{align-items:center;gap:8px;display:flex}",
  ".dis_label{min-width:0;color:var(--dsw-alias-label-primary);flex:1;font-size:13px;font-weight:500;line-height:1.5}",
  ".dis_badges{align-items:center;gap:8px;display:inline-flex}",
  ".dis_reset{font:inherit;color:var(--dsw-alias-label-secondary);cursor:pointer;background:none;border:none;padding:0;font-size:12px;line-height:1.5}",
  ".dis_reset:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
  ".dis_reset:disabled{cursor:default}",
  ".dis_hint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5}",
  /* The sound picker's select — the stock `.input` rules re-prefixed. */
  ".dis_select{height:34px;min-width:220px;padding:0 12px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);font:inherit;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);cursor:pointer}",
  ".dis_select:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary)}",
  ".dis_select:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}",
  /* The sound test button — the stock ghost-icon-button shape. */
  ".dis_iconBtn{align-items:center;display:inline-flex;height:26px;justify-content:center;width:26px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:transparent;border:none;border-radius:var(--dsw-radius-md);padding:0}",
  ".dis_iconBtn:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
  ".dis_iconBtn:disabled{cursor:default;opacity:0.5}",
  ".dis_iconBtn svg{height:16px;width:16px}",
  /* The stock `.field+.field` hairline only spans stock siblings; the wrapper carries the seam after a switch row. */
  ".dis_sep{border-top:0.5px solid var(--dsw-alias-border-l2)}",
  /* ── section groups: the host's sub-group idiom (dsh-client-ui-settings-models
     modelCatalog — small secondary title, hairline above every group but the first) ── */
  ".dis_group{flex-direction:column;display:flex}",
  ".dis_group+.dis_group{border-top:0.5px solid var(--dsw-alias-border-l2);padding-top:12px}",
  ".dis_groupTitle{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:500;line-height:18px}",
].join("");

const STYLE_TAG_ID = "dsh-tweaks/card.css";

/**
 * Inject the card's stylesheet once per page (idempotent; a second call
 * finds the existing tag and no-ops). No-op outside a DOM (node half,
 * tests).
 */
export function injectCardStyles(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector(`style[data-plugin-css="${STYLE_TAG_ID}"]`) !== null) return;
  const tag = document.createElement("style");
  tag.dataset.plugin = "dsh-tweaks";
  tag.dataset.pluginCss = STYLE_TAG_ID;
  tag.textContent = CARD_CSS;
  document.head.appendChild(tag);
}
