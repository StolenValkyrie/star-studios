const {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');

// ===== EDIT THESE =====
const WELCOME_CHANNEL_ID = '1537373856573169744';
const FOOTER_URL = 'https://cdn.phototourl.com/member/2026-11-30-65e80b78-e000-4075-bf72-f82db7e8f81d.png';

const LINKS = {
  dashboard: 'https://discord.com/channels/1537352600700329994/1537368767703552010',
  order: 'https://discord.com/channels/1537352600700329994/1537371641724665937',
  verify: 'https://discord.com/channels/1537352600700329994/1550925130232889406',
};

const welcomeText = (member) =>
  `Welcome <@${member.id}> (@${member.user.username}) to **${member.guild.name}**!\n-# The ***Star*** in your designs`;
// ======================

const linkButton = (label, url) =>
  new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);

function buildWelcome(member) {
  return new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(welcomeText(member))
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('welcome_count')
          .setLabel(String(member.guild.memberCount))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        linkButton('Verify', LINKS.verify),
        linkButton('Dashboard', LINKS.dashboard),
        linkButton('Services', LINKS.order)
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(FOOTER_URL)
      )
    );
}

async function sendWelcome(member) {
  const channel = await member.guild.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null);

  if (!channel || !channel.isTextBased()) {
    console.error('[Welcome] Welcome channel not found. Check WELCOME_CHANNEL_ID.');
    return false;
  }

  try {
    await channel.send({
      components: [buildWelcome(member)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { users: [member.id] },
    });
    return true;
  } catch (e) {
    console.error('[Welcome] Failed to send welcome message:', e.message);
    return false;
  }
}

async function handleMemberJoin(member) {
  if (member.user.bot) return;
  await sendWelcome(member);
}

module.exports = { buildWelcome, sendWelcome, handleMemberJoin };