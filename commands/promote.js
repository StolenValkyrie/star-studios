
const {
  SlashCommandBuilder,
  ContainerBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const { FOOTER } = require('../utils/config');
const { text, divider, gallery, msg } = require('../utils/components');

const BANNER_URL = 'https://cdn.phototourl.com/member/2026-12-08-8bbba972-7769-478d-ad7b-17f209479891.png';
const PROMOTION_CHANNEL_ID = '1579864652777525339';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('promote')
    .setDescription('Issue a staff promotion')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('staff').setDescription('Staff member being promoted').setRequired(true)
    )
    .addStringOption((o) =>
      o.setName('rank').setDescription('Their new rank').setRequired(true).setMaxLength(100)
    )
    .addStringOption((o) =>
      o.setName('reason').setDescription('Why they are being promoted').setRequired(true).setMaxLength(500)
    ),

  async execute(i) {
    const staff = i.options.getUser('staff');
    const rank = i.options.getString('rank');
    const reason = i.options.getString('reason');

    const container = new ContainerBuilder()
      .addMediaGalleryComponents(gallery(BANNER_URL))
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '# Promotion Notice\n' +
          `${staff}, great news! A promotion has been approved for you at **Star Studios™**. ` +
          'Your new position is listed below.'
        )
      )
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '## Promotion Details\n' +
          `**Staff:** ${staff}\n` +
          `**New rank:** ${rank}\n` +
          `**Reason:** ${reason}\n` +
          `**Date:** <t:${Math.floor(Date.now() / 1000)}:F>`
        )
      )
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '*Well done, and thank you for the work you put in. We\'re excited to see what you do next!*\n' +
          `-# Issued by ${i.user}`
        )
      );

    if (FOOTER) {
      container.addSeparatorComponents(divider());
      container.addMediaGalleryComponents(gallery(FOOTER));
    }

    const channel = await i.guild.channels.fetch(PROMOTION_CHANNEL_ID);

    if (!channel || !channel.isTextBased()) {
      return i.reply({
        content: 'Promotion channel not found or is not a text channel.',
        ephemeral: true,
      });
    }

    await i.deferReply({ ephemeral: true });

    await channel.send(
      msg(container, false, {
        allowedMentions: { users: [staff.id] },
      })
    );

    return i.editReply('Promotion notice successfully sent!');
  },
};