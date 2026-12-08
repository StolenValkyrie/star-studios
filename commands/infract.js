const {
  SlashCommandBuilder,
  ContainerBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const { FOOTER } = require('../utils/config');
const { text, divider, gallery, msg } = require('../utils/components');

const BANNER_URL = 'https://cdn.phototourl.com/member/2026-12-08-39e5e25e-5094-4c26-85fc-c4b82d61ead8.png';
const INFRACTION_CHANNEL_ID = '1579864710096883732';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('infract')
    .setDescription('Issue a staff infraction')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('staff').setDescription('Staff member receiving the infraction').setRequired(true)
    )
    .addStringOption((o) =>
      o
        .setName('type')
        .setDescription('Type of infraction')
        .setRequired(true)
        .addChoices(
          { name: 'Notice', value: 'Notice' },
          { name: 'Warning', value: 'Warning' },
          { name: 'Strike', value: 'Strike' },
          { name: 'Suspension', value: 'Suspension' },
          { name: 'Demotion', value: 'Demotion' },
          { name: 'Termination', value: 'Termination' }
        )
    )
    .addStringOption((o) =>
      o.setName('reason').setDescription('Reason for the infraction').setRequired(true).setMaxLength(500)
    ),

  async execute(i) {
    const staff = i.options.getUser('staff');
    const type = i.options.getString('type');
    const reason = i.options.getString('reason');

    const container = new ContainerBuilder()
      .addMediaGalleryComponents(gallery(BANNER_URL))
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '# Infraction Notice\n' +
          `${staff}, an infraction has been recorded against you at **Star Studios™**. ` +
          'Please read the details below carefully.'
        )
      )
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '## Infraction Details\n' +
          `**Staff:** ${staff}\n` +
          `**Type:** ${type}\n` +
          `**Reason:** ${reason}\n` +
          `**Date:** <t:${Math.floor(Date.now() / 1000)}:F>`
        )
      )
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '*If you feel this was issued by mistake, open a ticket and a member of management will look into it.*\n' +
          `-# Issued by ${i.user}`
        )
      );

    if (FOOTER) {
      container.addSeparatorComponents(divider());
      container.addMediaGalleryComponents(gallery(FOOTER));
    }

    const channel = await i.guild.channels.fetch(INFRACTION_CHANNEL_ID);

    if (!channel || !channel.isTextBased()) {
      return i.reply({
        content: 'Infraction channel not found or is not a text channel.',
        ephemeral: true,
      });
    }

    await i.deferReply({ ephemeral: true });

    await channel.send(
      msg(container, false, {
        allowedMentions: { users: [staff.id] },
      })
    );

    return i.editReply('Infraction notice successfully sent!');
  },
};