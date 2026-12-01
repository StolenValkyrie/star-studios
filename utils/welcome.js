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

const welcomeText = (member, joined) =>
  `Welcome <@${member.id}> (@${member.user.username}) to **${member.guild.name}**!\n-# The ***Star*** in your designs`;
// ======================

function buildWelcome(member) {
  const joined = Math.floor((member.joinedTimestamp ?? Date.now()) / 1000);

  return new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(welcomeText(member, joined)))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('welcome_count')
          .setLabel(String(member.guild.memberCount))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
          new ButtonBuilder().setLabel('Verify').setStyle(ButtonStyle.Link).setURL(LINKS.verify),
        new ButtonBuilder().setLabel('Dashboard').setStyle(ButtonStyle.Link).setURL(LINKS.dashboard),
        new ButtonBuilder().setLabel('Services').setStyle(ButtonStyle.Link).setURL(LINKS.order)
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(FOOTER_URL))
    );
}

async function sendWelcome(member) {
  const channel = await member.guild.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null);

  if (!channel || !channel.isTextBased()) {
    console.error('[Welcome] Welcome channel not found. Check WELCOME_CHANNEL_ID.');
    return false;
  }

  await channel.send({
    components: [buildWelcome(member)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { users: [member.id] },
  });

  return true;
}

async function handleMemberJoin(member) {
  if (member.user.bot) return;
  await sendWelcome(member);
}

module.exports = { buildWelcome, sendWelcome, handleMemberJoin };