/**
 * dsh-tweaks — the settings card's locale dictionaries (shared by the node
 * and client builds: type-only import of the slots layer).
 *
 * The key union merges into the host's `LocaleNamespaceMap` below — the
 * single declaration that types the whole pipeline: `ctx.locale.register`
 * checks the dictionaries against it (a missing or extra key is a compile
 * error), and the slot entry's `locale:` option puts the
 * framework-synthesized `t` seat on the card's props typed to the same
 * union. The frame's copy is the stock form frame's own vocabulary (the
 * host's Shell settings page speaks the same lines), so the card reads
 * like a host page in either language.
 *
 * The `LocaleDictOf` import is load-bearing, not just for the dict types:
 * under NodeNext a module augmentation is only honored when the augmenting
 * file also imports the augmented module.
 */

import type { LocaleDictOf } from "@deepseek-ai/dsh-client-ui-slots";

export const DSH_TWEAKS_LOCALE_KEYS = {
  unavailable: "unavailable",
  notificationsTitle: "notificationsTitle",
  turnEndAlert: "turnEndAlert",
  turnEndAlertHint: "turnEndAlertHint",
  alertOnUserQuestion: "alertOnUserQuestion",
  alertOnUserQuestionHint: "alertOnUserQuestionHint",
  turnEndSoundChoice: "turnEndSoundChoice",
  turnEndSoundChoiceHint: "turnEndSoundChoiceHint",
  soundNone: "soundNone",
  soundDefault: "soundDefault",
  soundLoadFailed: "soundLoadFailed",
  soundTest: "soundTest",
  turnEndSummary: "turnEndSummary",
  turnEndSummaryHint: "turnEndSummaryHint",
  alertOnFocusedSession: "alertOnFocusedSession",
  alertOnFocusedSessionHint: "alertOnFocusedSessionHint",
  imagesTitle: "imagesTitle",
  imageAutoOpen: "imageAutoOpen",
  imageAutoOpenHint: "imageAutoOpenHint",
  imageMaxWidth: "imageMaxWidth",
  imageMaxWidthHint: "imageMaxWidthHint",
  imageMaxHeight: "imageMaxHeight",
  imageMaxHeightHint: "imageMaxHeightHint",
  imageShowEnvelope: "imageShowEnvelope",
  imageShowEnvelopeHint: "imageShowEnvelopeHint",
  launcherTitle: "launcherTitle",
  launcherEnabled: "launcherEnabled",
  launcherEnabledHint: "launcherEnabledHint",
  launcherPath: "launcherPath",
  launcherPathHint: "launcherPathHint",
  invalidPath: "invalidPath",
  noCap: "noCap",
  invalidPx: "invalidPx",
  overridden: "overridden",
  reset: "reset",
  save: "save",
  saving: "saving",
  saveFailed: "saveFailed",
  readOnly: "readOnly",
} as const;

export type DshTweaksLocaleKey = (typeof DSH_TWEAKS_LOCALE_KEYS)[keyof typeof DSH_TWEAKS_LOCALE_KEYS];

declare module "@deepseek-ai/dsh-client-ui-slots" {
  interface LocaleNamespaceMap {
    /** The dsh-tweaks card's copy (src/dsh/card-locale.ts). */
    "dsh-tweaks": DshTweaksLocaleKey;
  }
}

export const en: LocaleDictOf<"dsh-tweaks"> = {
  unavailable: "This plugin is not loaded, so it cannot be configured right now.",
  notificationsTitle: "Notifications",
  turnEndAlert: "Alert when a turn ends",
  turnEndAlertHint:
    "Raise a system notification when a turn finishes, fails, is blocked, or hits the token limit. Subagent turns stay silent.",
  alertOnUserQuestion: "Alert when the agent asks a question",
  alertOnUserQuestionHint:
    "While the agent waits for your answer the turn is still running, so the turn-end alert never fires for it — this raises its own toast with the question.",
  turnEndSoundChoice: "Sound",
  turnEndSoundChoiceHint:
    "The sound played with the toast. None stays silent; failures keep their distinct tone.",
  soundNone: "None",
  soundDefault: "System default",
  soundLoadFailed: "The host's sound list is unavailable; the saved value is kept.",
  soundTest: "Play the current selection on the host",
  turnEndSummary: "Include the last reply",
  turnEndSummaryHint:
    "Append the end of the turn's last assistant text to the toast, so you see what finished without opening the session.",
  alertOnFocusedSession: "Alert on the session you're watching",
  alertOnFocusedSessionHint:
    "Also raise the alert when the finished session is the one you have selected and are looking at. Off by default: the alert stays silent while you're watching that session — a page that is closed or has gone quiet always alerts.",
  imagesTitle: "Images",
  imageAutoOpen: "Auto-open images",
  imageAutoOpenHint:
    "Show read_image results unrolled in the conversation — no expand step. Off, the image sits behind a Show image control.",
  imageMaxWidth: "Max width",
  imageMaxWidthHint: "The image's width cap in pixels. Leave empty to fill the row's available width.",
  imageMaxHeight: "Max height",
  imageMaxHeightHint: "The image's height cap in pixels. Leave empty for no cap.",
  imageShowEnvelope: "Show text envelope",
  imageShowEnvelopeHint: "Render the result's metadata (path, size, type) beside the image.",
  launcherTitle: "Launcher",
  launcherEnabled: "Open launcher route",
  launcherEnabledHint:
    "Mount the /dsh-open bookmark route: a redirect to this boot's tokenized GUI URL, so one permanent bookmark works across restarts on any device. The route hands the launch token to anyone who can reach the origin — keep the server on loopback behind your proxy's auth.",
  launcherPath: "Launcher path",
  launcherPathHint:
    "The route's absolute path, without a trailing slash (default /dsh-open). Saving moves the route in place — no restart.",
  invalidPath: "Enter an absolute path starting with / and no trailing slash, without spaces, ?, or #.",
  noCap: "No cap",
  invalidPx: "Enter a positive whole number of pixels, or leave empty for no cap.",
  overridden: "custom",
  reset: "Reset to default",
  save: "Save",
  saving: "Saving…",
  saveFailed: "The deployment did not accept these values; they were left for you to correct.",
  readOnly: "This deployment stores settings read-only.",
};

export const zh: LocaleDictOf<"dsh-tweaks"> = {
  unavailable: "该插件当前未加载，暂时无法配置。",
  notificationsTitle: "通知",
  turnEndAlert: "回合结束时提醒",
  turnEndAlertHint: "回合完成、失败、受阻或达到 token 上限时弹出系统通知。子代理回合保持静默。",
  alertOnUserQuestion: "Agent 提问时提醒",
  alertOnUserQuestionHint: "Agent 等待你回答时回合仍在进行，回合结束提醒不会触发——由此项单独弹出带问题的通知。",
  turnEndSoundChoice: "提示音",
  turnEndSoundChoiceHint: "通知播放的声音。选“无”则不播放；失败时保持不同的提示音。",
  soundNone: "无",
  soundDefault: "系统默认",
  soundLoadFailed: "无法获取主机的声音列表，保留当前已保存的值。",
  soundTest: "在主机上试听当前选择的声音",
  turnEndSummary: "附上最后回复",
  turnEndSummaryHint: "在通知正文附上回合最后一条 assistant 文本，无需打开会话即可看到结果。",
  alertOnFocusedSession: "提醒正在查看的会话",
  alertOnFocusedSessionHint:
    "回合结束的就是你选中且正在查看的会话时，也弹出提醒。默认关闭：看着该会话时保持安静；页面关闭或失活后照常提醒。",
  imagesTitle: "图像",
  imageAutoOpen: "自动展开图像",
  imageAutoOpenHint: "read_image 结果直接在会话中展开显示，无需点击展开。关闭后图像折叠在“显示图像”控件后面。",
  imageMaxWidth: "最大宽度",
  imageMaxWidthHint: "图像的宽度上限（像素）。留空则占满该行可用宽度。",
  imageMaxHeight: "最大高度",
  imageMaxHeightHint: "图像的高度上限（像素）。留空表示不限。",
  imageShowEnvelope: "显示文本信封",
  imageShowEnvelopeHint: "在图像旁渲染结果元数据（路径、尺寸、类型）。",
  launcherTitle: "启动书签",
  launcherEnabled: "启用启动路由",
  launcherEnabledHint:
    "挂载 /dsh-open 书签路由：重定向到本次启动带 token 的 GUI URL，使一个永久书签在重启后、在任意设备上都能用。该路由会向任何能访问该源的人发放启动 token——请保持服务监听回环地址，并由代理鉴权把关。",
  launcherPath: "启动路由路径",
  launcherPathHint: "路由的绝对路径，不含结尾斜杠（默认 /dsh-open）。保存后立即在原处重新挂载，无需重启。",
  invalidPath: "请输入以 / 开头、不含结尾斜杠、空格、? 或 # 的绝对路径。",
  noCap: "不限",
  invalidPx: "请输入正整数像素，或留空表示不限。",
  overridden: "已覆盖",
  reset: "恢复默认",
  save: "保存",
  saving: "保存中…",
  saveFailed: "本部署没有接受这些值，已保留供你修改。",
  readOnly: "本部署的设置为只读。",
};
