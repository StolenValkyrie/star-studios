
const { PermissionFlagsBits } = require('discord.js');
const { CH } = require('../utils/config');
const { box, msg } = require('../utils/components');
const { supportPanel } = require('../utils/tickets');

module.exports = {
  name: 'ticketpanel',
  permissions: PermissionFlagsBits.Administrator,

  async execute(m) {
    try {
      const channelId = CH.supportPanel;

      if (!channelId) {
        return m.reply('❌ SUPPORT_PANEL channel ID is missing from config.');
      }

      const target = await m.client.channels.fetch(channelId);

      if (!target || !target.isTextBased() || !target.send) {
        return m.reply('❌ Invalid support panel channel.');
      }

      const permissions = target.permissionsFor(m.client.user);

      if (!permissions?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks
      ])) {
        return m.reply('I do not have permission to post in the support panel channel.');
      }

      await target.send(msg(supportPanel()));

      await m.reply(
        msg(box({
          lines: [`Support panel posted in ${target}.`]
        }))
      );

    } catch (error) {
      console.error('Ticket panel error:', error);

      await m.reply(
        'Could not post the ticket panel. Check the channel ID and bot permissions.'
      ).catch(() => {});
    }
  },
};
