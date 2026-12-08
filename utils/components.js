const {
  MessageFlags, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder, SectionBuilder, ThumbnailBuilder, FileBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const { FOOTER } = require('./config');

const V2 = MessageFlags.IsComponentsV2;
const EPH = MessageFlags.Ephemeral;

const text = (s) => new TextDisplayBuilder().setContent(s);
const divider = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
const gallery = (url) => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));
const ts = (ms) => `<t:${Math.floor(new Date(ms).getTime() / 1000)}:F>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Builds a container (no accent colour). Order: banner, text, extras, buttons, footer.
 * The footer image is always the very last thing, below any buttons.
 * Pass footer:false for container-only replies.
 */
function box({ banner, lines = [], sections = [], rows = [], files = [], footer = true }) {
  const c = new ContainerBuilder();
  if (banner) c.addMediaGalleryComponents(gallery(banner));
  lines.forEach((l, i) => {
    if (i > 0) c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(text(l));
  });
  sections.forEach((s) => c.addSectionComponents(s));
  files.forEach((f) => c.addFileComponents(new FileBuilder().setURL(`attachment://${f}`)));
  rows.forEach((r) => c.addActionRowComponents(r));
  if (footer) {
    c.addSeparatorComponents(divider());
    c.addMediaGalleryComponents(gallery(FOOTER));
  }
  return c;
}

const section = (content, thumb) => {
  const s = new SectionBuilder().addTextDisplayComponents(text(content));
  if (thumb) s.setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb));
  return s;
};

// Message payload for reply()/send()
const msg = (container, ephemeral = false, extra = {}) => ({
  components: [container],
  flags: V2 | (ephemeral ? EPH : 0),  
  allowedMentions: { parse: [] },
  ...extra,
});
// Payload for editReply()
const edit = (container, extra = {}) => ({ components: [container], flags: V2, ...extra });

const btn = (id, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const row = (...b) => new ActionRowBuilder().addComponents(...b);

module.exports = { V2, EPH, text, divider, gallery, ts, sleep, box, section, msg, edit, btn, row };